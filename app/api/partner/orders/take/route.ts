import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { onDemandDeliveryService } from '@/services/OnDemandDeliveryService';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { toRoutePoolDTO, toTravellerOrderDTO } from '@/lib/dto';

const takeOrderSchema = z.object({
  orderIds: z.array(z.string().min(12)).min(1, 'Select at least one order').max(10),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

/**
 * POST /api/partner/orders/take
 * Atomically reserves one or more READY_FOR_PICKUP orders with a 20-minute server-controlled countdown.
 * Does NOT require a TravellerTrip.
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `partner:take:${session.userId}:${getClientIp(req)}`,
      30,
      60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many reservation requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const body = await req.json();
    const parsed = takeOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid take order payload' },
        { status: 400 }
      );
    }

    const result = await onDemandDeliveryService.takeOrders({
      partnerId: session.userId,
      partnerName: session.name,
      orderIds: parsed.data.orderIds,
      idempotencyKey: parsed.data.idempotencyKey,
    });

    const ordersDto = (result.orders || []).map((o: any) => {
      const dto = toTravellerOrderDTO(o);
      const loc = dto.deliveryLocation || {};
      return {
        ...dto,
        deliveryLocation: {
          city: loc.city || 'Destination Area',
          district: loc.district || '',
          state: loc.state || '',
          postalCode: loc.postalCode || '',
        },
        navigationUrl: undefined,
      };
    });
    const resObj = result.reservation;

    const safePool = result.routePool
      ? toRoutePoolDTO(
          {
            ...result.routePool,
            destination: {
              city: result.routePool.destination?.city || 'Destination Area',
              district: result.routePool.destination?.district || '',
              state: result.routePool.destination?.state || '',
              postalCode: result.routePool.destination?.postalCode || '',
            },
          },
          ordersDto
        )
      : null;

    return NextResponse.json({
      success: true,
      idempotentReplay: result.idempotentReplay,
      message: `Reserved ${ordersDto.length} order(s). Collect from shop within ${Math.round((resObj.durationSeconds || 1200) / 60)} minutes.`,
      reservation: {
        reservationId: resObj.reservationId,
        status: resObj.status,
        reservedAt: resObj.reservedAt,
        expiresAt: resObj.expiresAt,
        durationSeconds: resObj.durationSeconds,
        acceptedCompensationPaise: resObj.acceptedCompensationPaise,
      },
      routePool: safePool,
      orders: ordersDto,
    });
  } catch (err: any) {
    const msg = err?.message || 'Failed to reserve order';
    const isConflict =
      err?.code === 11000 ||
      err?.code === 112 ||
      msg.includes('E11000') ||
      msg.includes('WriteConflict') ||
      msg.includes('Conflict') ||
      msg.includes('already taken') ||
      msg.includes('active uncollected');
    const status = isConflict
      ? 409
      : msg.includes('Forbidden') || msg.includes('cooldown')
      ? 403
      : msg.includes('not found')
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
