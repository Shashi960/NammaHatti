import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ProblemReportModel } from '@/models/ProblemReport';
import { OrderModel } from '@/models/Order';
import { ShopModel } from '@/models/Shop';
import { reportProblemSchema } from '@/schemas/index';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp } from '@/lib/security';
import { toReportDTO } from '@/lib/dto';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(`reports:submit:${session.userId}:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many report submissions. Please wait before submitting another.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const parsed = reportProblemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid report payload' },
        { status: 400 }
      );
    }

    await connectDB();

    if (parsed.data.orderId) {
      const order: any = await OrderModel.findById(parsed.data.orderId).lean();
      if (!order) {
        return NextResponse.json({ error: 'Referenced order not found' }, { status: 404 });
      }
      const shopOwned: any =
        session.activeRole === 'SHOP'
          ? await ShopModel.findById(order.shopId).select('ownerId').lean()
          : null;
      const isParticipant =
        session.activeRole === 'ADMIN' ||
        order.customerId === session.userId ||
        Boolean(session.activeRole === 'SHOP' && shopOwned?.ownerId === session.userId) ||
        order.travellerId === session.userId;

      if (!isParticipant) {
        return NextResponse.json(
          { error: 'Forbidden: You cannot submit a report for an unrelated order' },
          { status: 403 }
        );
      }
    }

    let shopName: string | undefined;
    if (parsed.data.shopId) {
      const reportedShop: any = await ShopModel.findById(parsed.data.shopId)
        .select('businessName')
        .lean();
      if (!reportedShop) {
        return NextResponse.json({ error: 'Reported store not found' }, { status: 404 });
      }
      shopName = reportedShop.businessName;

      const existingDup = await ProblemReportModel.findOne({
        reporterId: session.userId,
        shopId: parsed.data.shopId,
        status: { $in: ['PENDING', 'INVESTIGATING'] },
      })
        .select('_id')
        .lean();
      if (existingDup) {
        return NextResponse.json(
          {
            error:
              'You already have an active report under review for this store. Duplicate reports are not permitted.',
          },
          { status: 409 }
        );
      }
    }

    const reportNumber = `REP-${Date.now().toString().slice(-6)}`;

    let report;
    try {
      report = await ProblemReportModel.create({
        reportNumber,
        reporterId: session.userId,
        reporterName: session.name,
        reporterRole: session.activeRole,
        orderId: parsed.data.orderId,
        shopId: parsed.data.shopId,
        shopName,
        category: parsed.data.category,
        description: parsed.data.description,
        status: 'PENDING',
      });
    } catch (createErr: any) {
      if (createErr?.code === 11000) {
        return NextResponse.json(
          { error: 'You already have an active report under review for this store.' },
          { status: 409 }
        );
      }
      throw createErr;
    }

    // Reports NEVER automatically suspend or reject a shop; they queue solely for admin review.
    return NextResponse.json({
      success: true,
      message: `Report ${reportNumber} submitted. Our support team will investigate promptly.`,
      report: toReportDTO(report.toObject()),
    });
  } catch (err: any) {
    console.error('Submit report error:', err);
    return NextResponse.json({ error: 'Failed to submit problem report' }, { status: 500 });
  }
}
