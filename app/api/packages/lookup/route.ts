import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { PackageModel } from '@/models/Package';
import { CustodyEventModel } from '@/models/CustodyEvent';
import { OrderModel } from '@/models/Order';
import { extractPackageIdFromQrOrManual, toPackageLabelDTO } from '@/lib/packageLabels';
import {
  toAdminOrderDTO,
  toAdminPackageDTO,
  toCustomerOrderDTO,
  toCustomerPackageDTO,
  toPartnerPackageDTO,
  toShopOrderDTO,
  toShopPackageDTO,
  toTravellerOrderDTO,
} from '@/lib/dto';

export const dynamic = 'force-dynamic';

/**
 * GET /api/packages/lookup?packageId=...
 * Authenticated QR / manual package ID lookup.
 * Strictly scopes response DTO & authorization by activeRole and ownership.
 * QR scan NEVER bypasses login or resource ownership checks.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rawInput =
      req.nextUrl.searchParams.get('packageId') ||
      req.nextUrl.searchParams.get('q') ||
      '';
    const packageId = extractPackageIdFromQrOrManual(rawInput);
    if (!packageId || packageId.length < 4 || packageId.length > 64) {
      return NextResponse.json({ error: 'Valid packageId is required' }, { status: 400 });
    }

    await connectDB();

    const pkg: any = await PackageModel.findOne({ packageId }).lean();
    if (!pkg) {
      return NextResponse.json({ error: 'Package not found' }, { status: 404 });
    }

    const order: any = await OrderModel.findById(pkg.orderId).lean();
    if (!order) {
      return NextResponse.json({ error: 'Associated order not found' }, { status: 404 });
    }

    const events: any[] = await CustodyEventModel.find({ packageId })
      .sort({ timestamp: 1 })
      .lean();

    if (session.activeRole === 'ADMIN') {
      return NextResponse.json(
        {
          success: true,
          package: toAdminPackageDTO(pkg, events),
          order: toAdminOrderDTO(order),
          label: toPackageLabelDTO(pkg),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (session.activeRole === 'SHOP') {
      const storeCheck = await authorizeBusinessStoreAccess(req, session, {
        pathStoreId: pkg.shopId,
      });
      if (storeCheck.errorResponse) return storeCheck.errorResponse;

      return NextResponse.json(
        {
          success: true,
          package: toShopPackageDTO(pkg, events),
          order: toShopOrderDTO(order),
          label: toPackageLabelDTO(pkg),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (session.activeRole === 'TRAVELLER') {
      const partnerAuth = await authorizeOperationalDeliveryPartner(session);
      if (!partnerAuth.authorized && partnerAuth.errorResponse) {
        return partnerAuth.errorResponse;
      }
      if (pkg.assignedPartnerId !== session.userId || order.travellerId !== session.userId) {
        return NextResponse.json(
          { error: 'Forbidden: This package is not assigned to you' },
          { status: 403 }
        );
      }
      return NextResponse.json(
        {
          success: true,
          package: toPartnerPackageDTO(pkg, events, {
            currentPartnerId: session.userId,
            includePickupPin: true,
          }),
          order: toTravellerOrderDTO(order),
          label: toPackageLabelDTO(pkg),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // CUSTOMER
    if (pkg.customerId !== session.userId || order.customerId !== session.userId) {
      return NextResponse.json(
        { error: 'Forbidden: This package belongs to another customer' },
        { status: 403 }
      );
    }
    return NextResponse.json(
      {
        success: true,
        package: toCustomerPackageDTO(pkg, events),
        order: toCustomerOrderDTO(order),
        label: toPackageLabelDTO(pkg),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Package lookup error:', err);
    return NextResponse.json({ error: 'Failed to look up package' }, { status: 500 });
  }
}
