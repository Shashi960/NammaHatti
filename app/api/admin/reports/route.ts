import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ProblemReportModel } from '@/models/ProblemReport';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toReportDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const reports = await ProblemReportModel.find().sort({ createdAt: -1 }).lean();
    return NextResponse.json({
      success: true,
      count: reports.length,
      reports: reports.map((r: any) => toReportDTO(r)),
    });
  } catch (err: any) {
    console.error('Get reports error:', err);
    return NextResponse.json({ error: 'Failed to retrieve reports' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const { reportId, status, resolutionNote } = body;

    if (!reportId || !status) {
      return NextResponse.json({ error: 'reportId and status are required' }, { status: 400 });
    }

    await connectDB();
    const report = await ProblemReportModel.findById(reportId);
    if (!report) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 });
    }

    report.status = status;
    report.resolutionNote = resolutionNote || '';
    report.resolvedBy = session.email;
    report.resolvedAt = new Date();
    await report.save();

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      action: `RESOLVE_REPORT_${status}`,
      targetType: 'REPORT',
      targetId: reportId,
      details: { resolutionNote, status },
    });

    return NextResponse.json({ success: true, report: toReportDTO(report.toObject()) });
  } catch (err: any) {
    console.error('Update report error:', err);
    return NextResponse.json({ error: 'Failed to update report' }, { status: 500 });
  }
}
