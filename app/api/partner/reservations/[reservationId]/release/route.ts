import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { onDemandDeliveryService } from '@/services/OnDemandDeliveryService';
import { verifyCsrfOrigin } from '@/lib/security';

const releaseSchema = z.object({
  reason: z.string().trim().max(200).optional(),
});

/**
 * POST /api/partner/reservations/[reservationId]/release
 * Voluntary partner release before physical pickup.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ reservationId: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const { reservationId } = await context.params;
    const body = await req.json().catch(() => ({}));
    const parsed = releaseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid release reason' }, { status: 400 });
    }

    const result = await onDemandDeliveryService.releaseReservation({
      reservationId,
      partnerId: session.userId,
      reason: parsed.data.reason,
    });

    return NextResponse.json({
      success: true,
      message: 'Order released back to Available Orders.',
      ...result,
    });
  } catch (err: any) {
    const msg = err?.message || 'Failed to release reservation';
    const status = msg.includes('Forbidden')
      ? 403
      : msg.includes('not found')
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
