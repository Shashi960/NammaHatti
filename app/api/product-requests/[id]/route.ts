import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/mongodb';
import { ProductRequestModel } from '@/models/ProductRequest';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { verifyCsrfOrigin } from '@/lib/security';
import { toProductRequestDTO } from '@/lib/dto';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER', 'SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid request ID' }, { status: 400 });
    }

    await connectDB();
    const doc: any = await ProductRequestModel.findById(id).lean();
    if (!doc) {
      return NextResponse.json({ error: 'Product request not found' }, { status: 404 });
    }

    if (session.activeRole === 'CUSTOMER') {
      if (doc.customerId !== session.userId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      return NextResponse.json({
        success: true,
        request: toProductRequestDTO(doc, { role: 'CUSTOMER' }),
      });
    }

    if (session.activeRole === 'SHOP') {
      const storeAccess = await authorizeBusinessStoreAccess(req, session, {
        requireExplicitStore: true,
        allowAdmin: false,
      });
      if (storeAccess.errorResponse) return storeAccess.errorResponse;
      return NextResponse.json({
        success: true,
        request: toProductRequestDTO(doc, {
          role: 'SHOP',
          shopId: storeAccess.shop._id.toString(),
        }),
      });
    }

    return NextResponse.json({
      success: true,
      request: toProductRequestDTO(doc, { role: 'ADMIN' }),
    });
  } catch (err: any) {
    console.error('Get product request detail error:', err);
    return NextResponse.json({ error: 'Failed to load product request' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid request ID' }, { status: 400 });
    }

    await connectDB();
    const doc: any = await ProductRequestModel.findById(id);
    if (!doc) {
      return NextResponse.json({ error: 'Product request not found' }, { status: 404 });
    }
    if (doc.customerId !== session.userId) {
      return NextResponse.json({ error: 'Forbidden: Only the requesting customer can cancel' }, { status: 403 });
    }
    if (doc.status === 'CANCELLED') {
      return NextResponse.json({ success: true, request: toProductRequestDTO(doc.toObject(), { role: 'CUSTOMER' }) });
    }

    doc.status = 'CANCELLED';
    await doc.save();

    return NextResponse.json({
      success: true,
      message: 'Product request cancelled cleanly',
      request: toProductRequestDTO(doc.toObject(), { role: 'CUSTOMER' }),
    });
  } catch (err: any) {
    console.error('Cancel product request error:', err);
    return NextResponse.json({ error: 'Failed to cancel product request' }, { status: 500 });
  }
}
