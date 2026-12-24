import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { ShopModel } from '@/models/Shop';
import { verifyCsrfOrigin } from '@/lib/security';

const hoursSchema = z.object({
  openingTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  closingTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  weeklyDaysOpen: z
    .array(z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']))
    .max(7)
    .optional(),
  isTemporarilyClosed: z.boolean().optional(),
  closureReason: z.string().trim().max(200).optional(),
  acceptingOrders: z.boolean().optional(),
});

/**
 * PATCH /api/business/stores/[id]/hours
 * Updates shop opening hours and temporary closure without cancelling existing active orders.
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const body = await req.json();
    const parsed = hoursSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid hours payload' },
        { status: 400 }
      );
    }

    await connectDB();
    const storeAccess = await authorizeBusinessStoreAccess(req, session, {
      body: { storeId: id },
      allowAdmin: true,
    });
    if (storeAccess.errorResponse) return storeAccess.errorResponse;

    const updated: any = await ShopModel.findByIdAndUpdate(
      id,
      { $set: parsed.data },
      { new: true }
    ).lean();

    return NextResponse.json({
      success: true,
      shop: {
        _id: updated._id.toString(),
        openingTime: updated.openingTime,
        closingTime: updated.closingTime,
        weeklyDaysOpen: updated.weeklyDaysOpen,
        isTemporarilyClosed: Boolean(updated.isTemporarilyClosed),
        closureReason: updated.closureReason || '',
        acceptingOrders: updated.acceptingOrders !== false,
      },
    });
  } catch (err: any) {
    console.error('Shop hours PATCH error:', err);
    return NextResponse.json({ error: 'Failed to update shop hours' }, { status: 500 });
  }
}
