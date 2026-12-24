'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { useCart } from '@/context/CartContext';
import { useLocation } from '@/context/LocationContext';
import { Product } from '@/types/product';
import { Shop } from '@/types/shop';
import { ProductDeliveryEligibility } from '@/lib/deliveryEligibility';
import { ProductCard, MarketplaceProduct } from '@/components/customer/ProductCard';
import {
  ArrowLeft,
  ShoppingBag,
  Plus,
  Minus,
  Store,
  MapPin,
  Star,
  Zap,
  Truck,
  CheckCircle,
  Share2,
  Clock,
  Package,
  AlertCircle,
} from 'lucide-react';

export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  const productId = params?.id;
  const router = useRouter();
  const { addItem } = useCart();
  const { currentLocation, hasCustomLocation } = useLocation();

  const [product, setProduct] = useState<(Product & { shop?: Shop; shopRating?: number | null }) | null>(null);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [eligibility, setEligibility] = useState<ProductDeliveryEligibility | null>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [similarProducts, setSimilarProducts] = useState<MarketplaceProduct[]>([]);
  const [masterOffers, setMasterOffers] = useState<any[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [selectedImage, setSelectedImage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState('');
  const [added, setAdded] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadProduct() {
      try {
        setLoading(true);
        setNotFoundError('');
        const geo = hasCustomLocation
          ? `?lat=${currentLocation.latitude}&lng=${currentLocation.longitude}`
          : '';
        const res = await fetch(`/api/products/${productId}${geo}`);
        const data = await res.json();
        if (!active) return;

        if (!res.ok || !data.product) {
          setNotFoundError(data.error || 'This product is unavailable or unlisted.');
          setProduct(null);
          return;
        }

        setProduct(data.product);
        setDistanceKm(
          typeof data.product.distanceKm === 'number' ? data.product.distanceKm : null
        );
        setEligibility(data.deliveryEligibility || null);
        setReviews(Array.isArray(data.reviews) ? data.reviews : []);
        setSimilarProducts(Array.isArray(data.similarProducts) ? data.similarProducts : []);
        if (data.product.masterProductId) {
          fetch(`/api/master-products/${encodeURIComponent(data.product.masterProductId)}/offers`)
            .then((r) => r.json())
            .then((mData) => {
              if (active && Array.isArray(mData.offers)) setMasterOffers(mData.offers);
            })
            .catch(() => {});
        } else {
          setMasterOffers([]);
        }

        // Record genuine view history in localStorage
        try {
          const prev = JSON.parse(localStorage.getItem('wb_recent_products') || '[]');
          const filtered = Array.isArray(prev)
            ? prev.filter((x: any) => x._id !== data.product._id)
            : [];
          const next = [data.product, ...filtered].slice(0, 6);
          localStorage.setItem('wb_recent_products', JSON.stringify(next));
        } catch {
          // ignore
        }
      } catch {
        if (active) setNotFoundError('Failed to load product details');
      } finally {
        if (active) setLoading(false);
      }
    }

    if (productId) void loadProduct();
    return () => {
      active = false;
    };
  }, [productId, hasCustomLocation, currentLocation]);

  const handleAddToCart = () => {
    if (!product || product.availability === 'OUT_OF_STOCK' || product.stock <= 0) return;
    const hasDiscount =
      typeof product.discountPrice === 'number' &&
      product.discountPrice > 0 &&
      product.discountPrice < product.price;

    addItem(
      {
        productId: product._id,
        shopId: product.shopId,
        shopName: product.shop?.businessName || product.shopName || 'Local Shop',
        name: product.name,
        price: hasDiscount ? product.discountPrice! : product.price,
        ...(hasDiscount ? { originalPrice: product.price } : {}),
        unit: product.unit,
        weightKg: product.weightKg,
        imageUrl: product.images?.[0] || '/placeholder-product.svg',
      },
      quantity
    );

    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  const handleBuyNow = () => {
    handleAddToCart();
    router.push('/cart');
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-slate-500">
        <div className="flex flex-col items-center space-y-2">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#0f766e] border-t-transparent" />
          <p className="text-xs">Loading verified listing...</p>
        </div>
      </div>
    );
  }

  if (notFoundError || !product) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-3">
        <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
        <h1 className="text-lg font-bold text-slate-900">Product Unavailable</h1>
        <p className="text-xs text-slate-500">
          {notFoundError || 'This item could not be found or belongs to an inactive store.'}
        </p>
        <Link
          href="/search"
          className="inline-block rounded-full bg-[#0f766e] px-5 py-2 text-xs font-bold text-white"
        >
          Browse Verified Products
        </Link>
      </div>
    );
  }

  const hasDiscount = Boolean(
    typeof product.discountPrice === 'number' &&
      product.discountPrice > 0 &&
      product.discountPrice < product.price
  );
  const effectivePrice = hasDiscount ? product.discountPrice! : product.price;
  const discountPercent = hasDiscount
    ? Math.round(((product.price - effectivePrice) / product.price) * 100)
    : 0;
  const images =
    product.images && product.images.length > 0 ? product.images : ['/placeholder-product.svg'];
  const isOutOfStock =
    product.availability === 'OUT_OF_STOCK' ||
    product.availability === 'UNAVAILABLE' ||
    product.stock <= 0;

  return (
    <div className="min-h-screen bg-[#f1f2f4] pb-24 md:pb-12">
      {/* Mobile Top Nav */}
      <div className="bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-between md:hidden sticky top-[57px] z-20">
        <button
          type="button"
          onClick={() => router.back()}
          className="flex items-center space-x-1 text-slate-700 text-xs font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back</span>
        </button>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => {
              if (navigator.share) {
                void navigator.share({ title: product.name, url: window.location.href });
              } else {
                void navigator.clipboard.writeText(window.location.href);
              }
            }}
            className="p-1.5 text-slate-600 hover:text-slate-900"
          >
            <Share2 className="h-4 w-4" />
          </button>
          <Link href="/cart" className="p-1.5 text-slate-600 hover:text-[#0f766e]">
            <ShoppingBag className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-2 sm:px-4 py-3 sm:py-6 space-y-6">
        {/* Main Product Panel */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Images */}
          <div className="md:col-span-5 flex flex-col items-center">
            <div className="h-64 sm:h-96 w-full rounded-xl border border-slate-100 flex items-center justify-center p-4 relative overflow-hidden bg-slate-50">
              {images[selectedImage] !== '/placeholder-product.svg' ? (
                <img
                  src={images[selectedImage]}
                  alt={product.name}
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center text-slate-300">
                  <Package className="h-14 w-14" />
                  <span className="text-xs font-semibold mt-2">No Photo Uploaded</span>
                </div>
              )}
              {hasDiscount && (
                <span className="absolute top-2.5 left-2.5 bg-[#059669] text-white text-xs font-bold px-2.5 py-0.5 rounded-full">
                  {discountPercent}% OFF
                </span>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex space-x-2 mt-3 overflow-x-auto no-scrollbar w-full justify-center">
                {images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImage(idx)}
                    className={`h-14 w-14 rounded border p-1 shrink-0 ${
                      selectedImage === idx
                        ? 'border-[#0f766e] ring-1 ring-[#0f766e]'
                        : 'border-slate-200'
                    }`}
                  >
                    <img src={img} alt="" className="h-full w-full object-contain" />
                  </button>
                ))}
              </div>
            )}

            <div className="hidden md:grid grid-cols-2 gap-3 w-full mt-6">
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={isOutOfStock}
                className="bg-[#0f766e] hover:bg-teal-800 text-white font-bold py-3.5 px-5 rounded-full shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>{isOutOfStock ? 'OUT OF STOCK' : added ? '✓ IN CART' : 'ADD TO CART'}</span>
              </button>

              <button
                type="button"
                onClick={handleBuyNow}
                disabled={isOutOfStock}
                className="bg-[#e11d48] hover:bg-rose-700 text-white font-bold py-3.5 px-5 rounded-full shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Zap className="h-4 w-4 fill-white" />
                <span>BUY NOW</span>
              </button>
            </div>
          </div>

          {/* Info Column */}
          <div className="md:col-span-7 space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/shops/${product.shopId}`}
                  className="text-xs font-bold text-[#0f766e] hover:underline uppercase tracking-wider inline-flex items-center gap-1"
                >
                  <Store className="h-3.5 w-3.5" />
                  <span>Sold by {product.shop?.businessName || 'Verified Shop'}</span>
                </Link>
                {product.brand && (
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                    Brand: {product.brand}
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 leading-snug">
                {product.name}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {typeof product.shop?.rating === 'number' && (product.shop?.reviewCount || 0) > 0 ? (
                <>
                  <span className="inline-flex items-center gap-1 bg-[#059669] text-white text-xs font-bold px-2 py-0.5 rounded">
                    <span>{product.shop.rating.toFixed(1)}</span>
                    <Star className="h-3 w-3 fill-white" />
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {product.shop.reviewCount} Store Review{product.shop.reviewCount === 1 ? '' : 's'}
                  </span>
                </>
              ) : (
                <span className="text-xs font-semibold text-slate-500">No store ratings yet</span>
              )}

              {product.shop?.verificationStatus === 'VERIFIED' && (
                <span className="bg-teal-50 text-[#0f766e] border border-teal-200 text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                  <CheckCircle className="h-3 w-3 fill-[#0f766e] text-white" />
                  <span>Verified Shop</span>
                </span>
              )}
            </div>

            {/* Pricing */}
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 flex items-baseline gap-3">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">₹{effectivePrice}</span>
              {hasDiscount && (
                <>
                  <span className="text-sm sm:text-base text-slate-400 line-through">₹{product.price}</span>
                  <span className="text-sm font-bold text-[#059669]">{discountPercent}% off</span>
                </>
              )}
              <span className="text-xs text-slate-500 ml-auto font-semibold">
                {product.stock > 0 ? `${product.stock} × ${product.unit} available` : 'Out of stock'}
              </span>
            </div>

            {/* Quantity */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-slate-600">Quantity:</span>
              <div className="flex items-center border border-slate-200 rounded-full overflow-hidden">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3 py-1.5 text-slate-600 hover:bg-slate-100"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="px-4 py-1 text-xs font-bold text-slate-900 border-x border-slate-200">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setQuantity((q) => Math.min(Math.max(1, product.stock || 1), q + 1))
                  }
                  disabled={isOutOfStock}
                  className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Honest Delivery Availability & Store Distance Box */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-900">
                  <Truck className="h-4 w-4 text-[#0f766e]" />
                  <span>{eligibility?.label || 'Delivery availability requires confirmation'}</span>
                </div>
                {typeof distanceKm === 'number' && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#ea580c]">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>~{distanceKm.toFixed(1)} km (straight-line est.)</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600">
                {eligibility?.detail ||
                  'Delivery availability and route assignment are confirmed during checkout.'}
              </p>
              {hasCustomLocation && (
                <p className="text-[11px] text-slate-500">
                  Selected area: <strong>{currentLocation.city || currentLocation.formattedAddress}</strong>
                </p>
              )}
            </div>

            {/* Specs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs pt-1">
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">CATEGORY</span>
                <span className="font-semibold text-slate-800">{product.categoryName || 'General'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">UNIT & WEIGHT</span>
                <span className="font-semibold text-slate-800">
                  {product.unit || 'piece'} · {product.weightKg || 0.5} kg
                </span>
              </div>
              {product.shop && (
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <span className="text-slate-400 block text-[10px]">STORE HOURS</span>
                  <span className="font-semibold text-slate-800 inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#0f766e]" />
                    {product.shop.openingTime} – {product.shop.closingTime}
                  </span>
                </div>
              )}
            </div>

            {/* Description */}
            <div className="pt-2 border-t border-slate-100">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                Description
              </h2>
              <p className="text-xs text-slate-700 leading-relaxed">
                {product.description || 'Verified listing supplied by neighbourhood store inventory.'}
              </p>
            </div>

            {/* Store Card */}
            {product.shop && (
              <div className="bg-teal-50/60 border border-teal-100 rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-bold text-xs text-slate-900 truncate">
                    {product.shop.businessName}
                  </h3>
                  <p className="text-[11px] text-slate-600 truncate">
                    {product.shop.address || product.shop.location?.formattedAddress}
                  </p>
                  {Number(product.shop.minOrderAmount || 0) > 0 && (
                    <p className="text-[10px] font-semibold text-amber-800 mt-0.5">
                      Shop minimum order: ₹{product.shop.minOrderAmount}
                    </p>
                  )}
                </div>
                <Link
                  href={`/shops/${product.shop._id}`}
                  className="bg-[#0f766e] text-white text-xs font-bold px-4 py-2 rounded-full shadow-sm hover:bg-teal-800 shrink-0"
                >
                  View Store
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Genuine Customer Reviews */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-3">
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            Verified Customer Reviews for {product.shop?.businessName || 'this Store'}
          </h2>
          {reviews.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {reviews.map((rev) => (
                <div key={rev._id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{rev.authorName}</span>
                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {rev.rating} <Star className="h-2.5 w-2.5 fill-white" />
                    </span>
                  </div>
                  {rev.comment && <p className="text-slate-600">{rev.comment}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No genuine customer reviews recorded yet.</p>
          )}
        </div>

        {/* Compare Identical Master Product Across Verified Shops */}
        {masterOffers.length > 1 && (
          <div className="bg-white rounded-2xl border border-[#A3B8A5] shadow-sm p-4 sm:p-6 space-y-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Compare Same Product Across Verified Shops ({masterOffers.length} stores)
              </h2>
              <p className="text-[11px] text-slate-500">
                Independent shop prices &amp; stock for the exact same catalog item.
              </p>
            </div>
            <div className="divide-y divide-slate-100 rounded-xl border border-[#D1DDD3]">
              {masterOffers.map((offer) => (
                <div
                  key={offer.productId}
                  className={`flex flex-wrap items-center justify-between gap-2 p-3 text-xs ${
                    offer.productId === product._id ? 'bg-emerald-50/70' : ''
                  }`}
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      {offer.shopName}
                      {offer.productId === product._id && (
                        <span className="ml-2 rounded bg-[#14532D] px-1.5 py-0.5 text-[10px] text-white">
                          Viewing
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {offer.city || offer.locality || 'Local Shop'} · Stock: {offer.stock} {offer.unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-extrabold text-[#14532D]">
                      ₹{offer.effectivePriceRupees}
                    </span>
                    {offer.productId !== product._id && (
                      <Link
                        href={`/products/${offer.productId}`}
                        className="rounded-full border border-[#A3B8A5] bg-white px-3 py-1 text-[11px] font-bold text-[#14532D] hover:bg-emerald-50"
                      >
                        View Offer
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Related Alternatives from Other Verified Shops */}
        {similarProducts.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Related Items from Other Verified Stores ({product.categoryName})
              </h2>
              <p className="text-[11px] text-slate-500">
                Alternative listings in the same category — compare brands, units, and shop distances before ordering.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {similarProducts.map((sp) => (
                <ProductCard
                  key={sp._id}
                  product={sp}
                  onAddToCart={(p, e) => {
                    e.preventDefault();
                    addItem({
                      productId: p._id,
                      shopId: p.shopId,
                      shopName: p.shopName || 'Verified Shop',
                      name: p.name,
                      price:
                        p.discountPrice && p.discountPrice < p.price ? p.discountPrice : p.price,
                      ...(p.discountPrice && p.discountPrice < p.price
                        ? { originalPrice: p.price }
                        : {}),
                      unit: p.unit,
                      weightKg: p.weightKg,
                      imageUrl: p.images?.[0] || '/placeholder-product.svg',
                    });
                  }}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Mobile Sticky Bottom Action Bar */}
      <div className="md:hidden fixed bottom-[52px] left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 py-2 flex items-center gap-2 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
        <button
          type="button"
          onClick={handleAddToCart}
          disabled={isOutOfStock}
          className="flex-1 bg-[#0f766e] hover:bg-teal-800 text-white font-bold py-2.5 px-3 text-xs rounded-full flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <ShoppingBag className="h-4 w-4" />
          <span>{isOutOfStock ? 'OUT OF STOCK' : added ? '✓ IN CART' : 'ADD TO CART'}</span>
        </button>

        <button
          type="button"
          onClick={handleBuyNow}
          disabled={isOutOfStock}
          className="flex-1 bg-[#e11d48] hover:bg-rose-700 text-white font-bold py-2.5 px-3 text-xs rounded-full flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Zap className="h-4 w-4 fill-white" />
          <span>BUY NOW</span>
        </button>
      </div>
    </div>
  );
}
