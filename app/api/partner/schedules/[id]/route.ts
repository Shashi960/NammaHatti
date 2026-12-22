import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/mongodb';
import { RecurringCommuteModel } from '@/models/RecurringCommute';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { recurringCommutePatchSchema } from '@/schemas/index';
import { toRecurringCommuteDTO } from '@/lib/dto';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session, { allowAdminBypass: true });
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid schedule ID' }, { status: 400 });
    }

    const doc: any = await RecurringCommuteModel.findById(id).lean();
    if (!doc || doc.status === 'DELETED') {
      return NextResponse.json({ error: 'Schedule not found' }, { status: 404 });
    }
    if (session.activeRole === 'TRAVELLER' && doc.partnerId !== session.userId) {
      return NextResponse.json({ error: 'Forbidden: Schedule belongs to another partner' }, { status: 403 });
    }

    return NextResponse.json({ success: true, schedule: toRecurringCommuteDTO(doc) });
  } catch (err: any) {
    console.error('Get schedule error:', err);
    return NextResponse.json({ error: 'Failed to load recurring schedule' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(`partner:schedule:patch:${session.userId}:${getClientIp(req)}`, 30, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid schedule ID' }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    const parsed = recurringCommutePatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid update payload' },
        { status: 400 }
      );
    }

    const doc: any = await RecurringCommuteModel.findById(id);
    if (!doc || doc.status === 'DELETED') {
      return NextResponse.json({ error: 'Schedule not found' }, { status: 404 });
    }
    if (doc.partnerId !== session.userId) {
      return NextResponse.json({ error: 'Forbidden: Schedule belongs to another partner' }, { status: 403 });
    }

    const d = parsed.data;
    if (d.action === 'PAUSE') {
      doc.status = 'PAUSED';
    } else if (d.action === 'RESUME') {
      const today = new Date().toISOString().slice(0, 10);
      const effectiveEnd = d.endDate || doc.endDate;
      if (effectiveEnd < today) {
        return NextResponse.json(
          { error: 'Expired schedule cannot be resumed without extending endDate' },
          { status: 400 }
        );
      }
      doc.status = 'ACTIVE';
    }

    if (d.title !== undefined) doc.title = d.title;
    if (d.weekdays !== undefined) doc.weekdays = Array.from(new Set(d.weekdays)).sort((a, b) => a - b);
    if (d.departureTime !== undefined) doc.departureTime = d.departureTime;
    if (d.estimatedArrivalTime !== undefined) doc.estimatedArrivalTime = d.estimatedArrivalTime;
    if (doc.estimatedArrivalTime <= doc.departureTime) {
      return NextResponse.json({ error: 'Arrival time must be after departure time' }, { status: 400 });
    }
    if (d.vehicleType !== undefined) doc.vehicleType = d.vehicleType;
    if (d.maxPackageCapacity !== undefined) doc.maxPackageCapacity = d.maxPackageCapacity;
    if (d.maxWeightKg !== undefined) doc.maxWeightKg = d.maxWeightKg;
    if (d.maxDetourKm !== undefined) doc.maxDetourKm = d.maxDetourKm;
    if (d.startDate !== undefined) doc.startDate = d.startDate;
    if (d.endDate !== undefined) doc.endDate = d.endDate;
    if (doc.endDate < doc.startDate) {
      return NextResponse.json({ error: 'End date must be on or after start date' }, { status: 400 });
    }
    if (d.notes !== undefined) doc.notes = d.notes;
    doc.autoAcceptEnabled = false;

    await doc.save();
    return NextResponse.json({ success: true, schedule: toRecurringCommuteDTO(doc.toObject()) });
  } catch (err: any) {
    console.error('Update schedule error:', err);
    return NextResponse.json({ error: 'Failed to update schedule' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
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

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid schedule ID' }, { status: 400 });
    }

    const doc: any = await RecurringCommuteModel.findById(id);
    if (!doc || doc.status === 'DELETED') {
      return NextResponse.json({ error: 'Schedule not found' }, { status: 404 });
    }
    if (doc.partnerId !== session.userId) {
      return NextResponse.json({ error: 'Forbidden: Schedule belongs to another partner' }, { status: 403 });
    }

    doc.status = 'DELETED';
    await doc.save();
    return NextResponse.json({ success: true, message: 'Schedule deleted cleanly' });
  } catch (err: any) {
    console.error('Delete schedule error:', err);
    return NextResponse.json({ error: 'Failed to delete schedule' }, { status: 500 });
  }
}
