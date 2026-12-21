'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle,
  MapPin,
  Package,
  ShoppingBag,
  Star,
  Store,
  Truck,
} from 'lucide-react';
import { Product } from '@/types/product';
import { Shop } from '@/types/shop';
import { ProductDeliveryEligibility } from '@/lib/deliveryEligibility';

export interface MarketplaceProduct extends Product {
  shopRating?: number | null;
  shop?: Shop | null;
  distanceKm?: number | null;
  distanceIsEstimate?: boolean;
  deliveryEligibility?: ProductDeliveryEligibility;
}

interface ProductCardProps {
  product: MarketplaceProduct;
  variant?: 'grid' | 'list';
  isAdded?: boolean;
  onAddToCart: (product: MarketplaceProduct, e: React.MouseEvent) => void;
}

export function ProductCard({
  product,
  variant = 'grid',
  isAdded = false,
  onAddToCart,
}: ProductCardProps) {
  const hasDiscount =
    typeof product.discountPrice === 'number' &&
    product.discountPrice > 0 &&
    product.discountPrice < product.price;
  const effectivePrice = hasDiscount ? product.discountPrice! : product.price;
  const discountPercent = hasDiscount
    ? Math.round(((product.price - effectivePrice) / product.price) * 100)
    : 0;

  const isOutOfStock =
    product.availability === 'OUT_OF_STOCK' ||
    product.availability === 'UNAVAILABLE' ||
    Number(product.stock || 0) <= 0;
  const isLowStock = !isOutOfStock && (product.availability === 'LOW_STOCK' || product.stock <= 3);
  const isVerifiedShop = product.shop?.verificationStatus === 'VERIFIED';
  const hasImage = Boolean(product.images?.[0] && product.images[0] !== '/placeholder-product.svg');

  const eligibilityLabel =
    product.deliveryEligibility?.label ||
    (isOutOfStock
      ? 'Out of stock'
      : product.distanceKm !== null && product.distanceKm !== undefined
      ? 'Available — delivery requires confirmation'
      : 'Set location for delivery availability');

  const stockBadge = isOutOfStock ? (
    <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 border border-rose-200">
      Out of Stock
    </span>
  ) : isLowStock ? (
    <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200">
      Low Stock ({product.stock} {product.unit})
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0f766e] border border-teal-200">
      In Stock · {product.unit}
    </span>
  );

  if (variant === 'list') {
    return (
      <div
        data-testid={`product-card-${product._id}`}
        className="bg-white rounded-2xl border border-slate-200/80 p-3 sm:p-4 hover:shadow-md transition-shadow flex flex-col sm:flex-row gap-3 sm:items-center justify-between"
      >
        <Link href={`/products/${product._id}`} className="flex gap-3 sm:gap-4 items-center flex-1 min-w-0">
          <div className="h-24 w-24 sm:h-28 sm:w-28 bg-slate-50 rounded-xl border border-slate-100 p-2 shrink-0 flex items-center justify-center relative overflow-hidden">
            {hasImage ? (
              <img
                src={product.images[0]}
                alt={product.name}
                loading="lazy"
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-slate-300">
                <Package className="h-8 w-8" />
                <span className="text-[9px] font-medium mt-1">No Image</span>
              </div>
            )}
            {hasDiscount && (
              <span className="absolute top-1.5 left-1.5 bg-[#059669] text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full">
                {discountPercent}% OFF
              </span>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 font-semibold">
              {product.brand && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 uppercase">
                  {product.brand}
                </span>
              )}
              <span className="inline-flex items-center gap-1 truncate">
                <Store className="h-3 w-3 text-[#0f766e] shrink-0" />
                <span className="truncate">{product.shopName || 'Verified Shop'}</span>
              </span>
              {isVerifiedShop && (
                <span className="inline-flex items-center gap-0.5 text-[#0f766e] font-bold">
                  <CheckCircle className="h-3 w-3 fill-[#0f766e] text-white" />
                  <span>Verified</span>
                </span>
              )}
              {typeof product.shopRating === 'number' && (
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-white font-bold">
                  {product.shopRating.toFixed(1)}
                  <Star className="h-2.5 w-2.5 fill-white" />
                </span>
              )}
            </div>

            <h3 className="font-bold text-sm text-slate-900 line-clamp-1 hover:text-[#0f766e]">
              {product.name}
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              {stockBadge}
              {typeof product.distanceKm === 'number' && (
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-600">
                  <MapPin className="h-3 w-3 text-[#ea580c]" />
                  <span>~{product.distanceKm.toFixed(1)} km est.</span>
                </span>
              )}
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-base font-extrabold text-slate-900">₹{effectivePrice}</span>
              {hasDiscount && (
                <>
                  <span className="text-xs text-slate-400 line-through">₹{product.price}</span>
                  <span className="text-xs font-bold text-[#059669]">Save ₹{product.price - effectivePrice}</span>
                </>
              )}
            </div>

            <p className="text-[11px] text-slate-500 flex items-center gap-1 line-clamp-1">
              <Truck className="h-3 w-3 text-[#0f766e] shrink-0" />
              <span>{eligibilityLabel}</span>
            </p>
          </div>
        </Link>

        <div className="shrink-0 flex sm:flex-col items-center sm:items-end justify-end gap-2">
          <button
            type="button"
            onClick={(e) => onAddToCart(product, e)}
            disabled={isOutOfStock}
            className="w-full sm:w-auto bg-[#0f766e] hover:bg-teal-800 text-white font-bold text-xs px-5 py-2.5 rounded-full shadow-sm transition-all active:scale-95 flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>{isOutOfStock ? 'Out of Stock' : isAdded ? '✓ In Cart' : 'Add to Cart'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={`product-card-${product._id}`}
      className="bg-white rounded-2xl border border-slate-200/80 p-3 hover:shadow-md transition-shadow flex flex-col justify-between group"
    >
      <Link href={`/products/${product._id}`} className="block space-y-1.5">
        <div className="h-36 sm:h-44 w-full rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center p-2 relative overflow-hidden">
          {hasImage ? (
            <img
              src={product.images[0]}
              alt={product.name}
              loading="lazy"
              className="h-full w-full object-contain group-hover:scale-105 transition-transform"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-slate-300">
              <Package className="h-9 w-9" />
              <span className="text-[10px] font-medium mt-1">Local Product</span>
            </div>
          )}
          {hasDiscount && (
            <span className="absolute top-1.5 left-1.5 bg-[#059669] text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-sm">
              {discountPercent}% OFF
            </span>
          )}
          {isVerifiedShop && (
            <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-white/95 px-2 py-0.5 text-[9px] font-bold text-[#0f766e] border border-teal-200 shadow-xs">
              <CheckCircle className="h-2.5 w-2.5 fill-[#0f766e] text-white" />
              <span>Verified</span>
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 font-semibold">
          <span className="truncate">{product.shopName || 'Verified Shop'}</span>
          {typeof product.shopRating === 'number' && (
            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1 py-0.5 text-[9px] font-bold text-white shrink-0">
              {product.shopRating.toFixed(1)}
              <Star className="h-2 w-2 fill-white" />
            </span>
          )}
        </div>

        {product.brand && (
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 truncate">
            {product.brand}
          </p>
        )}

        <h3 className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 group-hover:text-[#0f766e] min-h-[2.25rem]">
          {product.name}
        </h3>

        <div className="flex flex-wrap items-center gap-1.5">{stockBadge}</div>

        <div className="flex items-baseline gap-1.5 pt-0.5">
          <span className="text-sm sm:text-base font-extrabold text-slate-900">₹{effectivePrice}</span>
          {hasDiscount && (
            <span className="text-[11px] text-slate-400 line-through">₹{product.price}</span>
          )}
        </div>

        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500">
          {typeof product.distanceKm === 'number' ? (
            <span className="inline-flex items-center gap-0.5 font-semibold text-slate-700">
              <MapPin className="h-2.5 w-2.5 text-[#ea580c] shrink-0" />
              <span>~{product.distanceKm.toFixed(1)} km est.</span>
            </span>
          ) : (
            <span className="text-slate-400">Location optional</span>
          )}
        </div>

        <p className="text-[10px] text-slate-500 line-clamp-1">{eligibilityLabel}</p>
      </Link>

      <button
        type="button"
        onClick={(e) => onAddToCart(product, e)}
        disabled={isOutOfStock}
        className="mt-2.5 w-full bg-[#0f766e] hover:bg-teal-800 text-white font-bold text-xs py-2 rounded-full transition-all shadow-sm active:scale-95 flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <ShoppingBag className="h-3.5 w-3.5" />
        <span>{isOutOfStock ? 'Out of Stock' : isAdded ? '✓ In Cart' : 'Add to Cart'}</span>
      </button>
    </div>
  );
}
