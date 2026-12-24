'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { Shop } from '@/types/shop';
import { Product } from '@/types/product';
import { Badge } from '@/components/ui/Badge';
import { GoogleMap, MapMarker } from '@/components/maps/GoogleMap';
import {
  Star,
  MapPin,
  Clock,
  Phone,
  Plus,
  Minus,
  ShoppingBag,
  ArrowLeft,
  Check,
  MessageSquare,
  Flag,
  X,
} from 'lucide-react';

export default function ShopDetailPage() {
  const params = useParams<{ id: string }>();
  const shopId = params?.id;
  const { user } = useAuth();
  const { language } = useLanguage();
  const { addItem } = useCart();
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [shopSearch, setShopSearch] = useState('');
  const [shopCategory, setShopCategory] = useState('all');
  const [shopSort, setShopSort] = useState('relevance');
  const [searchingProducts, setSearchingProducts] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [totalProducts, setTotalProducts] = useState(0);
  const [reviews, setReviews] = useState<any[]>([]);
  const [isFavorite, setIsFavorite] = useState(false);
  const [favLoading, setFavLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [addedItem, setAddedItem] = useState<string | null>(null);

  // Review submission state
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Report shop modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<
    'FAKE_SHOP' | 'INCORRECT_INFO' | 'MISLEADING_LISTING' | 'SUSPICIOUS_PRICE' | 'SHOP_MISCONDUCT' | 'OTHER'
  >('INCORRECT_INFO');
  const [reportDescription, setReportDescription] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportMessage, setReportMessage] = useState('');
  const [reportError, setReportError] = useState('');

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setReportError('');
    setReportMessage('');
    setReportSubmitting(true);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: shop._id,
          category: reportCategory,
          description: reportDescription.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReportError(data.error || 'Could not submit report.');
        return;
      }
      setReportMessage('Report submitted for admin review. Thank you.');
      setReportDescription('');
    } catch {
      setReportError('Network error submitting report.');
    } finally {
      setReportSubmitting(false);
    }
  };

  useEffect(() => {
    async function loadShop() {
      if (!shopId) return;
      try {
        setLoading(true);
        const res = await fetch(`/api/shops/${shopId}`);
        const data = await res.json();
        if (data.shop) {
          setShop(data.shop);
          setProducts(data.products || []);
          setTotalProducts((data.products || []).length);
        }

        // Fetch reviews
        const revRes = await fetch(`/api/reviews?targetId=${shopId}&targetType=SHOP`);
        const revData = await revRes.json();
        if (revData.reviews) {
          setReviews(revData.reviews);
        }
      } catch (err) {
        console.error('Failed to load shop:', err);
      } finally {
        setLoading(false);
      }
    }

    loadShop();
  }, [shopId]);

  useEffect(() => {
    if (!shopId || !shop) return;
    const timer = setTimeout(async () => {
      setSearchingProducts(true);
      setSearchError('');
      try {
        const qs = new URLSearchParams({
          shopId: String(shopId),
          limit: '24',
          sort: shopSort,
        });
        if (shopSearch.trim()) qs.set('search', shopSearch.trim());
        if (shopCategory !== 'all') qs.set('categoryId', shopCategory);
        const res = await fetch(`/api/products?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          setSearchError(data.error || 'Failed to search shop products');
        } else {
          setProducts(data.products || []);
          setTotalProducts(data.total ?? (data.products || []).length);
        }
      } catch {
        setSearchError('Network error searching shop products.');
      } finally {
        setSearchingProducts(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [shopId, shop, shopSearch, shopCategory, shopSort]);

  const handleAddToCart = (product: Product) => {
    if (product.availability === 'OUT_OF_STOCK') return;
    const hasDiscount =
      typeof product.discountPrice === 'number' &&
      product.discountPrice > 0 &&
      product.discountPrice < product.price;

    addItem({
      productId: product._id,
      shopId: shop!._id,
      shopName: shop!.businessName,
      name: product.name,
      price: hasDiscount ? product.discountPrice! : product.price,
      ...(hasDiscount ? { originalPrice: product.price } : {}),
      unit: product.unit,
      weightKg: product.weightKg,
      imageUrl: product.images[0],
    });

    setAddedItem(product._id);
    setTimeout(() => setAddedItem(null), 1500);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      alert('Please log in to submit a review');
      return;
    }

    setSubmittingReview(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: `review-shop-${shopId}`,
          targetType: 'SHOP',
          targetId: shopId,
          rating,
          comment: reviewComment,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setReviews([data.review, ...reviews]);
        setReviewComment('');
      }
    } catch (err) {
      console.error('Failed to post review:', err);
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading || !shop) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-slate-500">
        Loading merchant profile...
      </div>
    );
  }

  const markers: MapMarker[] = [
    {
      id: shop._id,
      latitude: shop.location.latitude,
      longitude: shop.location.longitude,
      title: shop.businessName,
      label: '🏪 SHOP',
      color: 'brand',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Back button */}
      <Link href="/shops" className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-600 hover:text-brand-600">
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Shops Directory</span>
      </Link>

      {/* Shop Header Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-brand-700 bg-brand-50 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                {shop.category}
              </span>
              {shop.verificationStatus === 'VERIFIED' && (
                <Badge type="verified-shop" />
              )}
              {shop.minOrderAmount > 0 && (
                <span className="text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded font-medium">
                  Min. Order: ₹{shop.minOrderAmount}
                </span>
              )}
            </div>

            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              {shop.businessName}
            </h1>

            <p className="text-sm text-slate-600 leading-relaxed">{shop.description}</p>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 pt-1">
              <div className="flex items-center space-x-1 text-amber-600 font-semibold">
                <Star className="h-4 w-4 fill-current" />
                <span>
                  {typeof shop.rating === 'number' && shop.reviewCount > 0
                    ? shop.rating.toFixed(1)
                    : 'No rating yet'}
                </span>
                <span className="text-slate-400 font-normal">({shop.reviewCount || 0} customer reviews)</span>
              </div>
              <span>·</span>
              <div className="flex items-center space-x-1">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                <span>Operating Hours: {shop.openingTime} - {shop.closingTime}</span>
              </div>
              <span>·</span>
              <div className="flex items-center space-x-1">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                <span>{shop.address}, {shop.location.city}</span>
              </div>
              {user && (
                <button
                  type="button"
                  data-testid="favorite-shop-btn"
                  disabled={favLoading}
                  onClick={async () => {
                    setFavLoading(true);
                    try {
                      if (isFavorite) {
                        await fetch(`/api/customer/favorites?shopId=${encodeURIComponent(shop._id)}`, { method: 'DELETE' });
                        setIsFavorite(false);
                      } else {
                        const r = await fetch('/api/customer/favorites', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ shopId: shop._id }),
                        });
                        if (r.ok) setIsFavorite(true);
                      }
                    } finally {
                      setFavLoading(false);
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                    isFavorite
                      ? 'border-[#14532D] bg-[#14532D] text-white'
                      : 'border-slate-200 bg-white text-[#14532D] hover:bg-slate-50'
                  }`}
                >
                  <span>{isFavorite ? 'Following Shop ✓' : 'Follow Shop'}</span>
                </button>
              )}
              {user && (
                <button
                  type="button"
                  data-testid="report-shop-button"
                  onClick={() => {
                    setReportError('');
                    setReportMessage('');
                    setReportOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Flag className="h-3 w-3" />
                  <span>Report This Shop</span>
                </button>
              )}
            </div>
          </div>

          {/* Shop Location Map Thumbnail */}
          <div className="w-full md:w-72 overflow-hidden rounded-xl border border-slate-200 shadow-sm shrink-0">
            <div className="p-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-700 flex items-center justify-between">
              <span>Merchant Location</span>
              <span className="text-brand-600">{shop.location.city}</span>
            </div>
            <GoogleMap
              center={{ lat: shop.location.latitude, lng: shop.location.longitude }}
              markers={markers}
              interactive={false}
              height="160px"
            />
          </div>
        </div>
      </div>

      {/* Products Catalog */}
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Products &amp; Inventory</h2>
            <p className="text-xs text-slate-500">Live verified stock available in this shop</p>
          </div>
          <span className="text-xs text-slate-500 font-medium">
            {totalProducts} Products Listed
          </span>
        </div>

        {/* Shop-Specific Bilingual Search Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col sm:flex-row gap-2.5 shadow-sm">
          <input
            type="text"
            data-testid="shop-product-search-input"
            value={shopSearch}
            onChange={(e) => setShopSearch(e.target.value)}
            placeholder={language === 'kn' ? 'ಈ ಅಂಗಡಿಯಲ್ಲಿ ಹುಡುಕಿ' : 'Search within this shop'}
            className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs"
          />
          <select
            value={shopCategory}
            onChange={(e) => setShopCategory(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white"
            aria-label="Filter shop category"
          >
            <option value="all">All Categories</option>
            <option value="grocery">Grocery &amp; Essentials</option>
            <option value="vegetables">Vegetables &amp; Fruits</option>
            <option value="dairy">Dairy &amp; Bakery</option>
            <option value="beverages">Beverages</option>
          </select>
          <select
            value={shopSort}
            onChange={(e) => setShopSort(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white"
            aria-label="Sort shop products"
          >
            <option value="relevance">Relevance</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>

        {searchError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 font-semibold">
            {searchError}
          </div>
        )}

        {searchingProducts ? (
          <div className="text-xs text-slate-500 py-8 text-center">Searching within {shop.businessName}...</div>
        ) : products.length === 0 ? (
          <div
            data-testid="shop-search-empty-state"
            className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3"
          >
            <p className="text-sm font-bold text-slate-900">
              No matching products found in {shop.businessName}.
            </p>
            <p className="text-xs text-slate-600">
              Product not found? Request it from nearby shops.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Link
                href={`/customer/requests?q=${encodeURIComponent(shopSearch.trim())}`}
                data-testid="shop-empty-request-product-btn"
                className="px-4 py-2 rounded-full bg-[#F97316] text-white text-xs font-bold hover:bg-orange-600"
              >
                Request Product
              </Link>
              <Link
                href={`/search?q=${encodeURIComponent(shopSearch.trim())}`}
                className="px-4 py-2 rounded-full border border-slate-200 bg-white text-xs font-bold text-[#14532D] hover:bg-slate-50"
              >
                Search all nearby shops →
              </Link>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {products.map((prod: any) => (
            <div
              key={prod._id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:shadow-md transition-all"
            >
              <div className="space-y-2.5">
                {prod.nameKn && (
                  <p className="text-[11px] font-semibold text-[#14532D]">{prod.nameKn}</p>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-400">{prod.categoryName}</span>
                  <Badge
                    type={
                      prod.availability === 'IN_STOCK'
                        ? 'in-stock'
                        : prod.availability === 'LOW_STOCK'
                        ? 'low-stock'
                        : 'out-of-stock'
                    }
                  />
                </div>

                <Link href={`/products/${prod._id}`}>
                  <h3 className="font-bold text-sm text-slate-900 hover:text-brand-600 transition-colors line-clamp-1">
                    {prod.name}
                  </h3>
                </Link>

                <p className="text-xs text-slate-500 line-clamp-2">{prod.description}</p>

                <div className="text-[11px] text-slate-500">
                  Weight: {prod.weightKg} kg · SKU: {prod.sku}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <div className="text-base font-bold text-slate-900">
                    ₹{prod.discountPrice || prod.price}
                    {prod.discountPrice && (
                      <span className="ml-1 text-xs text-slate-400 line-through">₹{prod.price}</span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">per {prod.unit}</span>
                </div>

                <button
                  type="button"
                  onClick={() => handleAddToCart(prod)}
                  disabled={prod.availability === 'OUT_OF_STOCK'}
                  className={`flex items-center space-x-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-sm transition-all ${
                    addedItem === prod._id
                      ? 'bg-emerald-600 text-white'
                      : prod.availability === 'OUT_OF_STOCK'
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'bg-brand-600 text-white hover:bg-brand-700'
                  }`}
                >
                  {addedItem === prod._id ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Added!</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add to Cart</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
        )}
      </div>

      {/* Customer Reviews Section */}
      <div className="space-y-6 pt-6 border-t border-slate-200">
        <h3 className="text-xl font-bold text-slate-900">Customer Ratings & Reviews</h3>

        {/* Submit review */}
        {user && (
          <form onSubmit={handleReviewSubmit} className="rounded-xl bg-slate-50 p-4 border border-slate-200 space-y-3 max-w-xl">
            <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">Leave a Review</h4>
            <div className="flex items-center space-x-2">
              <span className="text-xs text-slate-600">Rating:</span>
              <div className="flex space-x-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1 text-amber-500 hover:scale-110 transition-transform"
                  >
                    <Star className={`h-4 w-4 ${star <= rating ? 'fill-current' : 'text-slate-300'}`} />
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Share your experience with this shop..."
              rows={2}
              className="w-full rounded-lg border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none"
            />

            <button
              type="submit"
              disabled={submittingReview}
              className="rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow hover:bg-brand-700 transition-colors"
            >
              {submittingReview ? 'Posting...' : 'Submit Review'}
            </button>
          </form>
        )}

        <div className="space-y-3">
          {reviews.map((rev) => (
            <div key={rev._id} className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">{rev.authorName}</span>
                <span className="text-amber-500 font-bold">★ {rev.rating}/5</span>
              </div>
              <p className="text-xs text-slate-600">{rev.comment || 'Verified purchase'}</p>
            </div>
          ))}

          {reviews.length === 0 && (
            <p className="text-xs text-slate-400">No reviews yet. Be the first to review this business!</p>
          )}
        </div>
      </div>

      {reportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Flag className="h-4 w-4 text-rose-600" />
                <span>Report {shop.businessName}</span>
              </h3>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Your report goes privately to NammaPete Administrators for investigation. Your identity is not shared with the shop owner.
            </p>
            {reportError && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">{reportError}</div>
            )}
            {reportMessage && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800">{reportMessage}</div>
            )}
            <form onSubmit={handleReportSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Reason Category</label>
                <select
                  value={reportCategory}
                  onChange={(e) => setReportCategory(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 p-2 bg-white"
                >
                  <option value="INCORRECT_INFO">Incorrect shop information / location</option>
                  <option value="FAKE_SHOP">Suspected fake or non-existent shop</option>
                  <option value="MISLEADING_LISTING">Misleading product listings</option>
                  <option value="SUSPICIOUS_PRICE">Suspicious pricing</option>
                  <option value="SHOP_MISCONDUCT">Shop misconduct</option>
                  <option value="OTHER">Other concern</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Details (minimum 5 characters)</label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={reportDescription}
                  onChange={(e) => setReportDescription(e.target.value)}
                  placeholder="Describe what looks incorrect or concerning..."
                  className="w-full rounded-lg border border-slate-300 p-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="rounded-full border border-slate-300 px-4 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={reportSubmitting}
                  className="rounded-full bg-rose-600 px-4 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {reportSubmitting ? 'Submitting...' : 'Submit Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
