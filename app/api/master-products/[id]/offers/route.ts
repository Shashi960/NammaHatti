import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { MasterProductModel } from '@/models/MasterProduct';
import { ProductModel } from '@/models/Product';
import { ShopModel } from '@/models/Shop';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    await connectDB();

    let masterProductId = id;
    if (!masterProductId.startsWith('MP-')) {
      const prod = await ProductModel.findById(id).select('masterProductId').lean();
      if (prod?.masterProductId) {
        masterProductId = prod.masterProductId;
      }
    }

    const master = await MasterProductModel.findOne({
      masterProductId,
      verificationStatus: 'VERIFIED',
    }).lean();

    if (!master) {
      return NextResponse.json({ masterProduct: null, offers: [] });
    }

    const listings = await ProductModel.find({
      masterProductId,
      isArchived: { $ne: true },
      isDraft: { $ne: true },
      availability: { $ne: 'UNAVAILABLE' },
    })
      .select('_id shopId name price pricePaise discountPrice discountPricePaise stock unit availability images')
      .lean();

    const shopIds = Array.from(new Set((listings as any[]).map((l) => String(l.shopId))));
    const shops = await ShopModel.find({
      _id: { $in: shopIds },
      verificationStatus: 'VERIFIED',
      isTemporarilyClosed: { $ne: true },
    })
      .select('_id businessName address location acceptingOrders isTemporarilyClosed')
      .lean();

    const shopMap = new Map<string, any>();
    for (const s of shops as any[]) shopMap.set(String(s._id), s);

    const offers = (listings as any[])
      .map((l) => {
        const shop = shopMap.get(String(l.shopId));
        if (!shop) return null;
        const effectivePaise =
          typeof l.discountPricePaise === 'number' && l.discountPricePaise > 0
            ? l.discountPricePaise
            : typeof l.pricePaise === 'number' && l.pricePaise > 0
            ? l.pricePaise
            : Math.round((l.discountPrice || l.price) * 100);
        return {
          productId: String(l._id),
          shopId: String(shop._id),
          shopName: shop.businessName,
          city: shop.location?.city || '',
          locality: shop.location?.formattedAddress || '',
          isOpenNow: !shop.isTemporarilyClosed && shop.acceptingOrders !== false,
          price: l.price,
          discountPrice: l.discountPrice,
          effectivePriceRupees: Math.round(effectivePaise / 100),
          effectivePricePaise: effectivePaise,
          stock: l.stock,
          availability: l.availability,
          unit: l.unit,
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => a.effectivePricePaise - b.effectivePricePaise);

    return NextResponse.json({
      masterProduct: {
        masterProductId: master.masterProductId,
        nameEn: master.nameEn,
        nameKn: master.nameKn,
        brand: master.brand,
        categoryName: master.categoryName,
        unit: master.unit,
        packageSize: master.packageSize,
      },
      offers,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to load shop offers' }, { status: 500 });
  }
}
