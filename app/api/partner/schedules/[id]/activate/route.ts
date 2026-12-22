import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { runWithTransaction } from '@/lib/mongodb';
import { RecurringCommuteModel } from '@/models/RecurringCommute';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { activateRecurringCommuteSchema } from '@/schemas/index';
import { notificationService } from '@/services/NotificationService';
import { toRecurringCommuteDTO, toTravellerTripDTO } from '@/lib/dto';

/**
 * POST /api/partner/schedules/[id]/activate
 * Explicitly confirms and instantiates ONE TravellerTrip for a specific `travelDate`.
 * Never auto-accepts orders, prevents duplicates for the same day, blocks paused/expired schedules,
 * and rejects overlapping active/planned commute time windows on the same day.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `partner:schedule:activate:${session.userId}:${getClientIp(req)}`,
      20,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many activation requests. Please wait.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid schedule ID' }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    const parsed = activateRecurringCommuteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Valid travelDate (YYYY-MM-DD) is required' },
        { status: 400 }
      );
    }

    const travelDate = parsed.data.travelDate;
    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const schedule: any = await RecurringCommuteModel.findById(id, null, opt);
      if (!schedule || schedule.status === 'DELETED') {
        return { errorStatus: 404, errorMsg: 'Recurring commute schedule not found' };
      }
      if (schedule.partnerId !== session.userId) {
        return { errorStatus: 403, errorMsg: 'Forbidden: Schedule belongs to another partner' };
      }
      if (schedule.status === 'PAUSED') {
        return { errorStatus: 400, errorMsg: 'Schedule is paused. Resume it before activating a trip.' };
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      if (schedule.status === 'EXPIRED' || schedule.endDate < todayStr || travelDate > schedule.endDate) {
        if (schedule.endDate < todayStr && schedule.status === 'ACTIVE') {
          schedule.status = 'EXPIRED';
          await schedule.save(opt);
        }
        return { errorStatus: 400, errorMsg: 'Recurring schedule has expired for this date.' };
      }
      if (travelDate < todayStr) {
        return { errorStatus: 400, errorMsg: 'Cannot activate a trip for a past date.' };
      }
      if (travelDate < schedule.startDate) {
        return { errorStatus: 400, errorMsg: `Travel date precedes schedule start date (${schedule.startDate}).` };
      }

      const [yr, mo, dy] = travelDate.split('-').map(Number);
      const dayOfWeek = new Date(Date.UTC(yr, mo - 1, dy)).getUTCDay();
      if (!Array.isArray(schedule.weekdays) || !schedule.weekdays.includes(dayOfWeek)) {
        return {
          errorStatus: 400,
          errorMsg: `Date ${travelDate} does not match the schedule's configured weekdays.`,
        };
      }

      const existingSameSchedule = await TravellerTripModel.findOne(
        {
          travellerId: session.userId,
          sourceScheduleId: schedule._id.toString(),
          sourceScheduleDate: travelDate,
          status: { $in: ['PLANNED', 'ACTIVE'] },
        },
        '_id',
        opt
      ).lean();

      if (existingSameSchedule) {
        return {
          errorStatus: 409,
          errorMsg: `A trip from this recurring schedule is already active for ${travelDate}.`,
        };
      }

      // Check overlapping time windows on the same date to prevent double capacity commitment
      const sameDayTrips: any[] = await TravellerTripModel.find(
        {
          travellerId: session.userId,
          travelDate,
          status: { $in: ['PLANNED', 'ACTIVE'] },
        },
        'departureTime estimatedArrivalTime status',
        opt
      ).lean();

      const overlapping = sameDayTrips.find(
        (t) =>
          t.departureTime < schedule.estimatedArrivalTime &&
          schedule.departureTime < t.estimatedArrivalTime
      );
      if (overlapping) {
        return {
          errorStatus: 409,
          errorMsg: `Overlapping trip exists on ${travelDate} (${overlapping.departureTime}–${overlapping.estimatedArrivalTime}).`,
        };
      }

      const [trip] = await TravellerTripModel.create(
        [
          {
            travellerId: session.userId,
            travellerName: session.name,
            travellerPhone: session.phone || '',
            origin: schedule.origin,
            destination: schedule.destination,
            travelDate,
            departureTime: schedule.departureTime,
            estimatedArrivalTime: schedule.estimatedArrivalTime,
            maxPackageCapacity: schedule.maxPackageCapacity,
            currentPackageCount: 0,
            maxWeightKg: schedule.maxWeightKg,
            currentWeightKg: 0,
            vehicleType: schedule.vehicleType,
            maxDetourKm: schedule.maxDetourKm,
            routeDistanceKm: schedule.routeDistanceKm,
            routeDurationMinutes: schedule.routeDurationMinutes ?? undefined,
            routeIsEstimate: schedule.routeIsEstimate,
            status: 'PLANNED',
            sourceScheduleId: schedule._id.toString(),
            sourceScheduleDate: travelDate,
            notes: schedule.notes || '',
          },
        ],
        opt
      );

      schedule.lastActivatedDate = travelDate;
      schedule.activatedTripsCount = (schedule.activatedTripsCount || 0) + 1;
      await schedule.save(opt);

      return {
        trip: trip.toObject(),
        schedule: schedule.toObject(),
      };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    await notificationService.notify({
      userId: session.userId,
      title: 'Scheduled Commute Activated',
      message: `Trip activated for ${travelDate} (${result.trip!.departureTime}–${result.trip!.estimatedArrivalTime}). Review compatible orders manually before accepting.`,
      type: 'ROUTE_FOUND',
      entityType: 'TRIP',
      entityId: result.trip!._id.toString(),
    });

    return NextResponse.json(
      {
        success: true,
        trip: toTravellerTripDTO(result.trip, { includePhone: true }),
        schedule: toRecurringCommuteDTO(result.schedule),
      },
      { status: 201 }
    );
  } catch (err: any) {
    if (
      err?.code === 11000 ||
      err?.code === 112 ||
      String(err?.message || '').includes('WriteConflict') ||
      String(err?.message || '').includes('Write conflict')
    ) {
      return NextResponse.json(
        { error: 'Trip already activated concurrently for this schedule and date.' },
        { status: 409 }
      );
    }
    console.error('Activate recurring commute error:', err);
    return NextResponse.json({ error: 'Failed to activate recurring trip' }, { status: 500 });
  }
}
