import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/mongodb';
import { ProductRequestModel } from '@/models/ProductRequest';
import { ProblemReportModel } from '@/models/ProblemReport';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { productRequestReportSchema } from '@/schemas/index';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER', 'SHOP', 'TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `prodreq:report:${session.userId}:${getClientIp(req)}`,
      10,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many report submissions' }, { status: 429 });
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid request ID' }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    const parsed = productRequestReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Valid reason required' },
        { status: 400 }
      );
    }

    await connectDB();
    const requestDoc: any = await ProductRequestModel.findById(id);
    if (!requestDoc) {
      return NextResponse.json({ error: 'Product request not found' }, { status: 404 });
    }

    requestDoc.reportCount = (requestDoc.reportCount || 0) + 1;
    await requestDoc.save();

    const reportNumber = `RPT-PR-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
    await ProblemReportModel.create({
      reportNumber,
      reporterId: session.userId,
      reporterName: session.name,
      reporterRole: session.activeRole,
      category: 'OTHER',
      description: `Product Request ${id} abuse report: ${parsed.data.reason}`,
      status: 'PENDING',
    });

    return NextResponse.json({
      success: true,
      reportNumber,
      message: 'Report submitted for administrator review.',
    });
  } catch (err: any) {
    console.error('Report product request error:', err);
    return NextResponse.json({ error: 'Failed to submit report' }, { status: 500 });
  }
}
