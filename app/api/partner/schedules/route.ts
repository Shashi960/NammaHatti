import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { RecurringCommuteModel } from '@/models/RecurringCommute';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { recurringCommuteSchema } from '@/schemas/index';
import { createLocation } from '@/types/location';
import { mapService } from '@/services/MapService';
import { toRecurringCommuteDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

/**
 * GET /api/partner/schedules
 * Lists recurring commute templates owned by the verified operational delivery partner.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session, { allowAdminBypass: true });
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const query: Record<string, any> = { status: { $ne: 'DELETED' } };
    if (session.activeRole === 'TRAVELLER') {
      query.partnerId = session.userId;
    }

    const schedules = await RecurringCommuteModel.find(query).sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({
      success: true,
      schedules: schedules.map((s: any) => toRecurringCommuteDTO(s)),
    });
  } catch (err: any) {
    console.error('Get recurring commutes error:', err);
    return NextResponse.json({ error: 'Failed to load recurring commute schedules' }, { status: 500 });
  }
}

/**
 * POST /api/partner/schedules
 * Creates a recurring commute template (auto-acceptance is strictly disabled).
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(`partner:schedule:create:${session.userId}:${getClientIp(req)}`, 20, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many schedule requests. Please wait.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const body = await req.json().catch(() => null);
    const parsed = recurringCommuteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid recurring schedule payload' },
        { status: 400 }
      );
    }

    const origin = createLocation(parsed.data.origin);
    const destination = createLocation(parsed.data.destination);
    const weekdays = Array.from(new Set(parsed.data.weekdays)).sort((a, b) => a - b);

    const corridor = await mapService.getRouteCorridor(
      { lat: origin.latitude, lng: origin.longitude },
      { lat: destination.latitude, lng: destination.longitude },
      parsed.data.vehicleType
    );

    const title =
      parsed.data.title ||
      `${origin.city || 'Origin'} → ${destination.city || 'Destination'} (${parsed.data.departureTime})`;

    const created = await RecurringCommuteModel.create({
      partnerId: session.userId,
      partnerName: session.name,
      title,
      origin,
      destination,
      routeGeometryPoints: corridor.points || [],
      routeDistanceKm: corridor.distanceKm,
      routeDurationMinutes: corridor.durationMinutes,
      routeIsEstimate: corridor.isEstimate,
      weekdays,
      departureTime: parsed.data.departureTime,
      estimatedArrivalTime: parsed.data.estimatedArrivalTime,
      vehicleType: parsed.data.vehicleType,
      maxPackageCapacity: parsed.data.maxPackageCapacity,
      maxWeightKg: parsed.data.maxWeightKg,
      maxDetourKm: parsed.data.maxDetourKm,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      status: 'ACTIVE',
      autoAcceptEnabled: false,
      notes: parsed.data.notes || '',
    });

    return NextResponse.json(
      {
        success: true,
        schedule: toRecurringCommuteDTO(created.toObject()),
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Create recurring commute error:', err);
    return NextResponse.json({ error: 'Failed to create recurring commute schedule' }, { status: 500 });
  }
}
