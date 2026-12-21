import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { travellerTripSchema } from '@/schemas/index';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { createLocation } from '@/types/location';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { mapService } from '@/services/MapService';
import { toTravellerTripDTO } from '@/lib/dto';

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

    const query: any = {};
    if (session.activeRole === 'TRAVELLER') {
      query.travellerId = session.userId;
    }

    const trips = await TravellerTripModel.find(query).sort({ createdAt: -1 }).lean();
    return NextResponse.json({
      success: true,
      trips: trips.map((t: any) =>
        toTravellerTripDTO(t, { includePhone: session.activeRole === 'TRAVELLER' })
      ),
    });
  } catch (err: any) {
    console.error('Get trips error:', err);
    return NextResponse.json({ error: 'Failed to retrieve trips' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();

    const partnerAuth = await authorizeOperationalDeliveryPartner(session, { allowAdminBypass: true });
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const body = await req.json();
    const parsed = travellerTripSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid trip data' },
        { status: 400 }
      );
    }

    const origin = createLocation({
      formattedAddress: parsed.data.origin.formattedAddress,
      latitude: parsed.data.origin.latitude,
      longitude: parsed.data.origin.longitude,
      city: parsed.data.origin.city,
      district: parsed.data.origin.district,
      state: parsed.data.origin.state,
      country: parsed.data.origin.country,
      postalCode: parsed.data.origin.postalCode,
      landmark: parsed.data.origin.landmark,
    });

    const destination = createLocation({
      formattedAddress: parsed.data.destination.formattedAddress,
      latitude: parsed.data.destination.latitude,
      longitude: parsed.data.destination.longitude,
      city: parsed.data.destination.city,
      district: parsed.data.destination.district,
      state: parsed.data.destination.state,
      country: parsed.data.destination.country,
      postalCode: parsed.data.destination.postalCode,
      landmark: parsed.data.destination.landmark,
    });

    if (
      parsed.data.estimatedArrivalTime <= parsed.data.departureTime
    ) {
      return NextResponse.json(
        { error: 'Estimated arrival time must be after departure time' },
        { status: 400 }
      );
    }

    const corridor = await mapService.getRouteCorridor(
      { lat: origin.latitude, lng: origin.longitude },
      { lat: destination.latitude, lng: destination.longitude },
      parsed.data.vehicleType
    );

    const trip = await TravellerTripModel.create({
      travellerId: session.userId,
      travellerName: session.name,
      travellerPhone: session.phone || '',
      origin,
      destination,
      travelDate: parsed.data.travelDate,
      departureTime: parsed.data.departureTime,
      estimatedArrivalTime: parsed.data.estimatedArrivalTime,
      vehicleType: parsed.data.vehicleType,
      maxPackageCapacity: parsed.data.maxPackageCapacity,
      currentPackageCount: 0,
      maxWeightKg: parsed.data.maxWeightKg,
      currentWeightKg: 0,
      maxDetourKm: parsed.data.maxDetourKm,
      routeDistanceKm: corridor.distanceKm,
      routeDurationMinutes: corridor.durationMinutes,
      routeIsEstimate: corridor.isEstimate,
      status: 'PLANNED',
      notes: parsed.data.notes,
    });

    return NextResponse.json({
      success: true,
      trip: toTravellerTripDTO(trip.toObject(), { includePhone: session.activeRole === 'TRAVELLER' }),
      isKycVerified: true,
    });
  } catch (err: any) {
    console.error('Create trip error:', err);
    return NextResponse.json({ error: 'Failed to create trip' }, { status: 500 });
  }
}
