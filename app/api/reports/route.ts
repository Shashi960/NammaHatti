import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ProblemReportModel } from '@/models/ProblemReport';
import { OrderModel } from '@/models/Order';
import { reportProblemSchema } from '@/schemas/index';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toReportDTO } from '@/lib/dto';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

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
      const isParticipant =
        session.role === 'ADMIN' ||
        order.customerId === session.userId ||
        (session.shopId && order.shopId === session.shopId) ||
        order.travellerId === session.userId;

      if (!isParticipant) {
        return NextResponse.json(
          { error: 'Forbidden: You cannot submit a report for an unrelated order' },
          { status: 403 }
        );
      }
    }

    const reportNumber = `REP-${Date.now().toString().slice(-6)}`;

    const report = await ProblemReportModel.create({
      reportNumber,
      reporterId: session.userId,
      reporterName: session.name,
      reporterRole: session.role,
      orderId: parsed.data.orderId,
      category: parsed.data.category,
      description: parsed.data.description,
      status: 'PENDING',
    });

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
