import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { routeMatchingService } from '@/services/RouteMatchingService';
import { notificationService } from '@/services/NotificationService';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { toRoutePoolDTO, toTravellerOrderDTO } from '@/lib/dto';

const acceptSelectionSchema = z.object({
  tripId: z.string().min(12, 'tripId is required'),
  orderIds: z.array(z.string().min(12)).min(1, 'Select at least one order').max(25),
});

/**
 * POST /api/partner/assignments/accept
 * Transaction-safe all-or-nothing acceptance of selected individual, multi-shop,
 * or full destination-group orders along an approved partner's declared trip.
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(`partner:accept:${session.userId}:${getClientIp(req)}`, 30, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many assignment requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const body = await req.json();
    const parsed = acceptSelectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid selection payload' },
        { status: 400 }
      );
    }

    const { routePool, orders } = await routeMatchingService.acceptSelectedOrdersForTrip(
      parsed.data.tripId,
      parsed.data.orderIds,
      session.userId,
      session.name
    );

    const assignedOrdersDto = orders.map((o: any) => toTravellerOrderDTO(o));

    for (const ord of orders as any[]) {
      await notificationService.notify({
        userId: ord.customerId,
        title: 'Delivery Partner Assigned',
        message: `${session.name} is assigned to collect from ${ord.shopName} and deliver order #${ord.orderNumber}.`,
        type: 'TRAVELLER_ASSIGNED',
        entityType: 'ORDER',
        entityId: ord._id.toString(),
      });
    }

    return NextResponse.json({
      success: true,
      message: `Accepted ${assignedOrdersDto.length} order(s) into Route Pool ${routePool.poolCode}`,
      routePool: toRoutePoolDTO(routePool, assignedOrdersDto),
      orders: assignedOrdersDto,
    });
  } catch (err: any) {
    const msg = err?.message || 'Failed to accept selected orders';
    const isDupKey =
      err?.code === 11000 ||
      err?.code === 112 ||
      msg.includes('E11000') ||
      msg.includes('WriteConflict') ||
      msg.includes('Write conflict');
    const status =
      isDupKey ||
      msg.includes('Conflict') ||
      msg.includes('claimed') ||
      msg.includes('already') ||
      msg.includes('active route pool') ||
      msg.includes('concurrent')
        ? 409
        : msg.includes('Forbidden') || msg.includes('verification') || msg.includes('locality')
        ? 403
        : msg.includes('not found') || msg.includes('do not exist')
        ? 404
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
