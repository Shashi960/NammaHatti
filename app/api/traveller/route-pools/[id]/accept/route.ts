import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { routeMatchingService } from '@/services/RouteMatchingService';
import { notificationService } from '@/services/NotificationService';
import { OrderModel } from '@/models/Order';
import { toRoutePoolDTO } from '@/lib/dto';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    await connectDB();

    const partnerAuth = await authorizeOperationalDeliveryPartner(session, { allowAdminBypass: true });
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const pool = await routeMatchingService.acceptRoutePool(id, session.userId, session.name);

    const orders: any[] = await OrderModel.find({ _id: { $in: pool.orderIds } }).lean();
    for (const ord of orders) {
      await notificationService.notify({
        userId: ord.customerId,
        title: 'Traveller Assigned! 🚗',
        message: `${session.name} is travelling your way and has been assigned to pick up and deliver your order #${ord.orderNumber}.`,
        type: 'TRAVELLER_ASSIGNED',
        entityType: 'ORDER',
        entityId: ord._id.toString(),
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Route pool successfully accepted!',
      routePool: toRoutePoolDTO(pool),
    });
  } catch (err: any) {
    const msg = err?.message || 'Failed to accept route pool';
    const status = msg.includes('already') || msg.includes('claimed')
      ? 409
      : msg.includes('KYC') || msg.includes('locality') || msg.includes('Forbidden')
      ? 403
      : msg.includes('not found')
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
