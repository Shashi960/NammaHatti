import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ReviewModel } from '@/models/Review';
import { OrderModel } from '@/models/Order';
import { ShopModel } from '@/models/Shop';
import { reviewSchema } from '@/schemas/index';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toReviewDTO } from '@/lib/dto';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const targetId = url.searchParams.get('targetId');
    const targetType = url.searchParams.get('targetType');

    const query: any = {};
    if (targetId) query.targetId = targetId;
    if (targetType) query.targetType = targetType;

    await connectDB();
    const reviews = await ReviewModel.find(query).sort({ createdAt: -1 }).limit(50).lean();

    return NextResponse.json({
      success: true,
      count: reviews.length,
      reviews: reviews.map((r: any) => toReviewDTO(r)),
    });
  } catch (err: any) {
    console.error('Get reviews error:', err);
    return NextResponse.json({ error: 'Failed to retrieve reviews' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid review data' },
        { status: 400 }
      );
    }

    await connectDB();

    // Verify order exists, is delivered/completed, and user participated in the order
    const order: any = await OrderModel.findById(parsed.data.orderId).lean();
    if (!order) {
      return NextResponse.json(
        { error: 'Reviews require a valid completed order' },
        { status: 400 }
      );
    }

    if (!['DELIVERED', 'COMPLETED'].includes(order.orderStatus)) {
      return NextResponse.json(
        { error: 'Orders can only be reviewed after delivery' },
        { status: 400 }
      );
    }

    if (parsed.data.targetType === 'SHOP' || parsed.data.targetType === 'TRAVELLER') {
      if (order.customerId !== session.userId) {
        return NextResponse.json(
          { error: 'Forbidden: Only the order customer can review this shop or traveller' },
          { status: 403 }
        );
      }
      if (parsed.data.targetType === 'SHOP' && order.shopId !== parsed.data.targetId) {
        return NextResponse.json({ error: 'Target shop does not match order' }, { status: 400 });
      }
      if (parsed.data.targetType === 'TRAVELLER' && order.travellerId !== parsed.data.targetId) {
        return NextResponse.json({ error: 'Target traveller does not match order' }, { status: 400 });
      }
    } else if (parsed.data.targetType === 'CUSTOMER') {
      if (order.travellerId !== session.userId) {
        return NextResponse.json(
          { error: 'Forbidden: Only the assigned traveller can rate the customer' },
          { status: 403 }
        );
      }
      if (order.customerId !== parsed.data.targetId) {
        return NextResponse.json({ error: 'Target customer does not match order' }, { status: 400 });
      }
    }

    const review = await ReviewModel.create({
      orderId: parsed.data.orderId,
      authorId: session.userId,
      authorName: session.name,
      authorRole: session.role === 'TRAVELLER' ? 'TRAVELLER' : 'CUSTOMER',
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      rating: parsed.data.rating,
      comment: parsed.data.comment,
    });

    if (parsed.data.targetType === 'SHOP') {
      const allShopReviews = await ReviewModel.find({
        targetId: parsed.data.targetId,
        targetType: 'SHOP',
      }).lean();
      if (allShopReviews.length > 0) {
        const avg = allShopReviews.reduce((sum, r) => sum + r.rating, 0) / allShopReviews.length;
        await ShopModel.findByIdAndUpdate(parsed.data.targetId, {
          rating: Math.round(avg * 10) / 10,
          reviewCount: allShopReviews.length,
        });
      }
    }

    return NextResponse.json({ success: true, review: toReviewDTO(review.toObject()) });
  } catch (err: any) {
    if (err?.code === 11000) {
      return NextResponse.json(
        { error: 'You have already submitted a review for this order' },
        { status: 409 }
      );
    }
    console.error('Create review error:', err);
    return NextResponse.json({ error: 'Failed to submit review' }, { status: 500 });
  }
}
