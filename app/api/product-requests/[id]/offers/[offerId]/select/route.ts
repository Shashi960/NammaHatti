import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { runWithTransaction } from '@/lib/mongodb';
import { ProductRequestModel } from '@/models/ProductRequest';
import { ProductModel } from '@/models/Product';
import { ShopModel } from '@/models/Shop';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { verifyCsrfOrigin } from '@/lib/security';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import { fromPaise } from '@/lib/money';
import { toProductRequestDTO } from '@/lib/dto';

/**
 * POST /api/product-requests/[id]/offers/[offerId]/select
 * Customer selects a valid, non-expired offer from a verified shop.
 * NEVER creates a paid order automatically! Instead, creates/updates a real Product listing
 * at the server-confirmed offer price & stock so it flows into the existing secure checkout.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string; offerId: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['CUSTOMER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id, offerId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid request ID' }, { status: 400 });
    }

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};
      const requestDoc: any = await ProductRequestModel.findById(id, null, opt);
      if (!requestDoc) {
        return { errorStatus: 404, errorMsg: 'Product request not found' };
      }
      if (requestDoc.customerId !== session.userId) {
        return { errorStatus: 403, errorMsg: 'Forbidden: Only the requesting customer may select an offer' };
      }
      if (requestDoc.status === 'CANCELLED') {
        return { errorStatus: 400, errorMsg: 'Request was cancelled' };
      }
      if (requestDoc.expiresAt.getTime() <= Date.now()) {
        requestDoc.status = 'EXPIRED';
        await requestDoc.save(opt);
        return { errorStatus: 400, errorMsg: 'Product request has expired' };
      }

      const offer = (requestDoc.offers || []).find((o: any) => o.offerId === offerId);
      if (!offer) {
        return { errorStatus: 404, errorMsg: 'Offer not found' };
      }
      if (offer.expiresAt.getTime() <= Date.now() || offer.status === 'EXPIRED') {
        offer.status = 'EXPIRED';
        await requestDoc.save(opt);
        return { errorStatus: 400, errorMsg: 'This shop offer has expired' };
      }

      const shop: any = await ShopModel.findById(offer.shopId, null, opt).lean();
      if (!shop || !isStorePubliclyOrderable(shop)) {
        return { errorStatus: 400, errorMsg: 'Selected store is no longer verified or active' };
      }

      const unitPriceRupees = fromPaise(offer.confirmedPricePaise);
      let linkedProduct: any = null;
      if (offer.linkedProductId && mongoose.Types.ObjectId.isValid(offer.linkedProductId)) {
        const candidate: any = await ProductModel.findById(offer.linkedProductId, null, opt);
        if (
          candidate &&
          candidate.shopId === offer.shopId &&
          String(candidate.description || '').includes(offer.offerId)
        ) {
          linkedProduct = candidate;
        }
      }
      if (!linkedProduct) {
        const slugCat = String(requestDoc.category || 'other')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');
        const [createdProd] = await ProductModel.create(
          [
            {
              shopId: offer.shopId,
              name: requestDoc.productName,
              description: requestDoc.description || `Fulfilled customer request (${offer.offerId})`,
              categoryId: slugCat || 'other',
              categoryName: requestDoc.category,
              brand: requestDoc.brand || '',
              price: unitPriceRupees,
              stock: offer.availableQuantity,
              unit: requestDoc.unit || 'unit',
              weightKg: 0.5,
              images: requestDoc.referenceImageUrl ? [requestDoc.referenceImageUrl] : [],
              availability: offer.availableQuantity > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
              isArchived: false,
            },
          ],
          opt
        );
        linkedProduct = createdProd;
        offer.linkedProductId = createdProd._id.toString();
      } else {
        linkedProduct.price = unitPriceRupees;
        linkedProduct.stock = Math.max(linkedProduct.stock, offer.availableQuantity);
        linkedProduct.availability = 'IN_STOCK';
        await linkedProduct.save(opt);
      }

      offer.status = 'SELECTED';
      requestDoc.selectedOfferId = offer.offerId;
      requestDoc.status = 'OFFER_SELECTED';
      await requestDoc.save(opt);

      const cartQty = Math.min(requestDoc.requiredQuantity, offer.availableQuantity);
      return {
        request: requestDoc.toObject(),
        cartItem: {
          productId: linkedProduct._id.toString(),
          shopId: offer.shopId,
          shopName: shop.businessName,
          name: linkedProduct.name,
          price: unitPriceRupees,
          unit: linkedProduct.unit,
          weightKg: linkedProduct.weightKg || 0.5,
          stock: linkedProduct.stock,
          quantity: cartQty,
          imageUrl: linkedProduct.images?.[0] || '',
        },
      };
    });

    if ('errorStatus' in result && result.errorStatus) {
      return NextResponse.json({ error: result.errorMsg }, { status: result.errorStatus });
    }

    return NextResponse.json({
      success: true,
      message: 'Offer accepted. Added to cart for standard secure checkout (no payment created yet).',
      cartItem: result.cartItem,
      request: toProductRequestDTO(result.request, { role: 'CUSTOMER' }),
    });
  } catch (err: any) {
    console.error('Select product request offer error:', err);
    return NextResponse.json({ error: 'Failed to select offer' }, { status: 500 });
  }
}
