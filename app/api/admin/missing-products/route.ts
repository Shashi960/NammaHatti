import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { MissingProductCandidateModel } from '@/models/MissingProductCandidate';
import { MasterProductModel } from '@/models/MasterProduct';
import { AdminActionModel } from '@/models/AdminAction';
import { normalizeSearchTerm } from '@/lib/bilingualSearch';
import { verifyCsrfOrigin } from '@/lib/security';

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  await connectDB();
  const { searchParams } = new URL(req.url);
  const status = (searchParams.get('status') || 'PENDING_REVIEW').trim();
  const categoryId = (searchParams.get('categoryId') || '').trim();
  const filter: Record<string, unknown> = {};
  if (status !== 'all') filter.reviewStatus = status;
  if (categoryId) filter.categoryId = categoryId;

  const [candidates, topCategories] = await Promise.all([
    MissingProductCandidateModel.find(filter).sort({ demandCount: -1, lastRequestedAt: -1 }).limit(100).lean(),
    MissingProductCandidateModel.aggregate([
      { $group: { _id: '$categoryId', totalRequests: { $sum: '$demandCount' }, uniqueItems: { $sum: 1 } } },
      { $sort: { totalRequests: -1 } },
      { $limit: 10 },
    ]),
  ]);

  return NextResponse.json({ candidates, topCategories });
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const candidateId = typeof body?.candidateId === 'string' ? body.candidateId.trim() : '';
    const action = body?.action as 'PROMOTE' | 'LINK' | 'MERGE' | 'REJECT';
    if (!candidateId || !['PROMOTE', 'LINK', 'MERGE', 'REJECT'].includes(action)) {
      return NextResponse.json({ error: 'candidateId and valid action (PROMOTE|LINK|MERGE|REJECT) are required' }, { status: 400 });
    }

    await connectDB();
    const cand = await MissingProductCandidateModel.findOne({ candidateId });
    if (!cand) return NextResponse.json({ error: 'Missing product candidate not found' }, { status: 404 });

    if (action === 'REJECT') {
      cand.reviewStatus = 'REJECTED';
      cand.reviewedByAdminId = session.userId;
      cand.reviewNote = typeof body?.note === 'string' ? body.note.trim() : 'Rejected';
      await cand.save();
      return NextResponse.json({ candidate: cand.toObject() });
    }

    if (action === 'MERGE') {
      const targetId = typeof body?.targetCandidateId === 'string' ? body.targetCandidateId.trim() : '';
      const target = await MissingProductCandidateModel.findOne({ candidateId: targetId });
      if (!target) return NextResponse.json({ error: 'Target candidate not found' }, { status: 404 });
      target.demandCount += cand.demandCount;
      target.sourceRequestIds = Array.from(new Set([...target.sourceRequestIds, ...cand.sourceRequestIds]));
      await target.save();
      cand.reviewStatus = 'MERGED';
      cand.mergedIntoCandidateId = target.candidateId;
      cand.reviewedByAdminId = session.userId;
      await cand.save();
      return NextResponse.json({ candidate: cand.toObject(), mergedInto: target.toObject() });
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      if (action === 'LINK') {
        const masterId = typeof body?.masterProductId === 'string' ? body.masterProductId.trim() : '';
        const master = await MasterProductModel.findOne({ masterProductId: masterId, verificationStatus: 'VERIFIED' }).session(dbSession).lean();
        if (!master) throw new Error('Target VERIFIED MasterProduct not found');
        cand.reviewStatus = 'LINKED_TO_MASTER';
        cand.linkedMasterProductId = master.masterProductId;
        cand.reviewedByAdminId = session.userId;
        await cand.save({ session: dbSession });
        return { candidate: cand.toObject(), masterProductId: master.masterProductId };
      }

      const nameEn = typeof body?.nameEn === 'string' && body.nameEn.trim() ? body.nameEn.trim() : cand.proposedNameEn;
      const nameKn = typeof body?.nameKn === 'string' ? body.nameKn.trim() : cand.proposedNameKn || '';
      const authorizePublicImageReuse = body?.authorizePublicImageReuse === true;
      const masterProductId = `MP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      await MasterProductModel.create(
        [
          {
            masterProductId,
            nameEn,
            nameKn,
            brand: cand.brand || '',
            categoryId: cand.categoryId,
            categoryName: cand.categoryId,
            subcategory: cand.subcategory || '',
            unit: cand.unit || 'piece',
            attributes: cand.attributes || {},
            images: authorizePublicImageReuse ? cand.referenceImageUrls : [],
            source: 'ADMIN_REVIEWED_CANDIDATE',
            verificationStatus: 'VERIFIED',
            normalizedName: normalizeSearchTerm(nameEn),
            normalizedBrand: normalizeSearchTerm(cand.brand || ''),
            normalizedSize: '',
            normalizedVariant: '',
            createdBy: session.userId,
            updatedBy: session.userId,
          },
        ],
        { session: dbSession }
      );

      cand.reviewStatus = 'PROMOTED_TO_MASTER';
      cand.linkedMasterProductId = masterProductId;
      cand.publicImageReuseAuthorized = authorizePublicImageReuse;
      cand.reviewedByAdminId = session.userId;
      await cand.save({ session: dbSession });

      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: 'ADMIN',
            action: 'PROMOTE_MISSING_CANDIDATE',
            targetType: 'MISSING_PRODUCT_CANDIDATE',
            targetId: cand.candidateId,
            details: { masterProductId, authorizePublicImageReuse },
          },
        ],
        { session: dbSession }
      );

      return { candidate: cand.toObject(), masterProductId };
    });

    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Candidate review failed' }, { status: 400 });
  }
}
