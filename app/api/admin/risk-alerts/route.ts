import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { RiskAlertModel } from '@/models/RiskAlert';
import { AdminActionModel } from '@/models/AdminAction';
import { riskMonitoringService } from '@/services/RiskMonitoringService';

export const dynamic = 'force-dynamic';

const reviewAlertSchema = z.object({
  alertId: z.string().min(1),
  status: z.enum(['ACKNOWLEDGED', 'RESOLVED', 'DISMISSED']),
  reviewNote: z.string().trim().min(5, 'Review note of at least 5 characters is required').max(500),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const { searchParams } = new URL(req.url);
    const shouldScan = searchParams.get('scan') === 'true' || searchParams.get('refresh') === 'true';
    const status = searchParams.get('status')?.trim();
    const category = searchParams.get('category')?.trim();
    const severity = searchParams.get('severity')?.trim();

    let createdDuringScan = 0;
    if (shouldScan) {
      const scanRes = await riskMonitoringService.scanAndSyncAlerts();
      createdDuringScan = scanRes.createdCount;
    }

    const filter: Record<string, any> = {};
    if (status && status !== 'ALL') filter.status = status;
    if (category && category !== 'ALL') filter.category = category;
    if (severity && severity !== 'ALL') filter.severity = severity;

    const alerts = await RiskAlertModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const summary = {
      open: await RiskAlertModel.countDocuments({ status: 'OPEN' }),
      acknowledged: await RiskAlertModel.countDocuments({ status: 'ACKNOWLEDGED' }),
      resolved: await RiskAlertModel.countDocuments({ status: 'RESOLVED' }),
      highSeverityOpen: await RiskAlertModel.countDocuments({ status: 'OPEN', severity: 'HIGH' }),
    };

    return NextResponse.json({
      success: true,
      createdDuringScan,
      summary,
      alerts,
    });
  } catch (err: any) {
    console.error('Admin risk alerts GET error:', err);
    return NextResponse.json({ error: 'Failed to load operational risk alerts' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `admin:risk:${session.userId}:${getClientIp(req)}`,
      40,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many requests.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    if (body?.action === 'RUN_SCAN') {
      await connectDB();
      const scanRes = await riskMonitoringService.scanAndSyncAlerts();
      return NextResponse.json({ success: true, createdDuringScan: scanRes.createdCount });
    }

    const parsed = reviewAlertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid alert update payload' },
        { status: 400 }
      );
    }

    await connectDB();
    const { alertId, status, reviewNote } = parsed.data;
    const existing: any = await RiskAlertModel.findById(alertId);
    if (!existing) {
      return NextResponse.json({ error: 'Risk alert not found' }, { status: 404 });
    }

    const prevStatus = existing.status;
    existing.status = status;
    existing.reviewedBy = session.userId;
    existing.reviewedAt = new Date();
    existing.reviewNote = reviewNote;
    await existing.save();

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: `RISK_ALERT_${status}`,
      targetType: 'ORDER',
      targetId: existing.entityId,
      previousStatus: prevStatus,
      newStatus: status,
      reason: reviewNote,
      details: {
        alertCode: existing.alertCode,
        category: existing.category,
        entityType: existing.entityType,
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ success: true, alert: existing.toObject() });
  } catch (err: any) {
    console.error('Admin risk alert POST error:', err);
    return NextResponse.json({ error: 'Failed to update risk alert' }, { status: 500 });
  }
}
