import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { ProductModel } from '@/models/Product';
import { MasterProductModel } from '@/models/MasterProduct';
import { AdminActionModel } from '@/models/AdminAction';
import { normalizeSearchTerm } from '@/lib/bilingualSearch';
import { verifyCsrfOrigin } from '@/lib/security';

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    await connectDB();
    const status = new URL(req.url).searchParams.get('status') || 'PENDING_REVIEW';
    const submissions = await ProductModel.find({ catalogSubmissionStatus: status })
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();
    return NextResponse.json({ submissions });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to load catalog submissions' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const productId = typeof body?.productId === 'string' ? body.productId.trim() : '';
    const action = body?.action as 'promote' | 'link' | 'reject';
    const note = typeof body?.note === 'string' ? body.note.trim() : '';

    if (!productId || !['promote', 'link', 'reject'].includes(action)) {
      return NextResponse.json({ error: 'productId and valid action (promote|link|reject) are required' }, { status: 400 });
    }

    await connectDB();
    const product = await ProductModel.findById(productId);
    if (!product) {
      return NextResponse.json({ error: 'Product submission not found' }, { status: 404 });
    }

    if (action === 'reject') {
      product.catalogSubmissionStatus = 'REJECTED';
      product.catalogReviewNote = note || 'Rejected by admin';
      await product.save();
      await AdminActionModel.create({
        adminId: session.userId,
        adminEmail: session.email,
        actorRole: 'ADMIN',
        action: 'REJECT_CATALOG_SUBMISSION',
        targetType: 'PRODUCT',
        targetId: String(product._id),
        reason: product.catalogReviewNote,
      });
      return NextResponse.json({ status: 'REJECTED', productId: String(product._id) });
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      let masterProductId = '';

      if (action === 'link') {
        const existingMasterId = typeof body?.existingMasterProductId === 'string' ? body.existingMasterProductId.trim() : '';
        const existingMaster = await MasterProductModel.findOne({
          masterProductId: existingMasterId,
          verificationStatus: 'VERIFIED',
        }).session(dbSession);
        if (!existingMaster) {
          throw new Error('Target VERIFIED MasterProduct not found');
        }
        masterProductId = existingMaster.masterProductId;
      } else {
        const nameEn = typeof body?.nameEn === 'string' && body.nameEn.trim() ? body.nameEn.trim() : product.name;
        const nameKn = typeof body?.nameKn === 'string' ? body.nameKn.trim() : product.nameKn || '';
        const unit = typeof body?.unit === 'string' && body.unit.trim() ? body.unit.trim() : product.unit || 'piece';
        const brand = typeof body?.brand === 'string' ? body.brand.trim() : product.brand || '';
        const packageSize = typeof body?.packageSize === 'string' ? body.packageSize.trim() : '';
        const variant = typeof body?.variant === 'string' ? body.variant.trim() : '';
        masterProductId = `MP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

        await MasterProductModel.create(
          [
            {
              masterProductId,
              nameEn,
              nameKn,
              descriptionEn: product.description || '',
              descriptionKn: product.descriptionKn || '',
              brand,
              categoryId: product.categoryId,
              categoryName: product.categoryName,
              variant,
              packageSize,
              unit,
              barcode: product.barcode || undefined,
              images: Array.isArray(product.images) ? product.images : [],
              searchAliases: product.searchAliases || [],
              transliterationAliases: product.transliterationAliases || [],
              source: 'SHOP_SUBMISSION',
              verificationStatus: 'VERIFIED',
              normalizedName: normalizeSearchTerm(nameEn),
              normalizedBrand: normalizeSearchTerm(brand),
              normalizedVariant: normalizeSearchTerm(variant),
              normalizedPackageSize: normalizeSearchTerm(packageSize),
              createdBy: session.userId,
              updatedBy: session.userId,
            },
          ],
          { session: dbSession }
        );
      }

      // Preserve existing shop Product._id, price, pricePaise, stock, availability, and historical Order snapshots
      product.masterProductId = masterProductId;
      product.catalogSubmissionStatus = 'APPROVED';
      product.catalogReviewNote = note || 'Approved and linked to Master Catalog';
      await product.save({ session: dbSession });

      await AdminActionModel.create(
        [
          {
            adminId: session.userId,
            adminEmail: session.email,
            actorRole: 'ADMIN',
            action: action === 'promote' ? 'PROMOTE_TO_MASTER_CATALOG' : 'LINK_TO_MASTER_CATALOG',
            targetType: 'PRODUCT',
            targetId: String(product._id),
            reason: product.catalogReviewNote,
            details: { masterProductId },
          },
        ],
        { session: dbSession }
      );

      return { status: 'APPROVED', productId: String(product._id), masterProductId };
    });

    return NextResponse.json(result);
  } catch (err: any) {
    if (err?.code === 11000) {
      return NextResponse.json({ error: 'Duplicate master product or store already lists this master product' }, { status: 409 });
    }
    return NextResponse.json({ error: err.message || 'Failed to process submission' }, { status: 500 });
  }
}
