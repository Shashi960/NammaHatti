'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Store,
  ShoppingBag,
  MapPin,
  Search,
  ChevronRight,
  Star,
  Flame,
  Tag,
  CheckCircle,
  Navigation,
  Loader2,
  Clock,
  User,
  Package,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLocation } from '@/context/LocationContext';
import { useCart } from '@/context/CartContext';
import { Shop } from '@/types/shop';
import { ShopMap } from '@/components/maps/ShopMap';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { LocationPromptBanner } from '@/components/maps/LocationPromptBanner';
import { ProductCard, MarketplaceProduct } from '@/components/customer/ProductCard';

export default function HomePage() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const {
    currentLocation,
    hasCustomLocation,
    setCurrentLocation,
    clearLocation,
    detectCurrentLocation,
    isLocating,
  } = useLocation();
  const { addItem, totalItems } = useCart();

  const [searchInput, setSearchInput] = useState('');
  const [nearbyShops, setNearbyShops] = useState<Shop[]>([]);
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [offerProducts, setOfferProducts] = useState<MarketplaceProduct[]>([]);
  const [recentProducts, setRecentProducts] = useState<MarketplaceProduct[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [addedItem, setAddedItem] = useState<string | null>(null);

  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || 'NammaPete';
  const brandTagline = process.env.NEXT_PUBLIC_BRAND_TAGLINE || 'Local Shops. Local Journeys. Local Connections.';
  const isCustomerPrefix = pathname.startsWith('/customer');
  const searchBase = isCustomerPrefix ? '/customer/search' : '/search';
  const shopsBase = isCustomerPrefix ? '/customer/shops' : '/shops';
  const cartHref = isCustomerPrefix ? '/customer/cart' : '/cart';
  const ordersHref = isCustomerPrefix ? '/customer/orders' : '/orders';
  const profileHref = isCustomerPrefix ? '/customer/profile' : '/login';

  useEffect(() => {
    try {
      const storedRecent = localStorage.getItem('wb_recent_products');
      if (storedRecent) {
        const parsed = JSON.parse(storedRecent);
        if (Array.isArray(parsed)) setRecentProducts(parsed.slice(0, 6));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        setLoading(true);
        const geoParams = hasCustomLocation
          ? `lat=${currentLocation.latitude}&lng=${currentLocation.longitude}&`
          : '';

        const [catRes, shopRes, prodRes, offersRes] = await Promise.all([
          fetch('/api/categories'),
          fetch(`/api/shops?${geoParams}mode=${hasCustomLocation ? 'nearby' : 'all'}&radius=25&limit=8`),
          fetch(
            `/api/products?${geoParams}mode=${hasCustomLocation ? 'nearby' : 'all'}&radius=15&sort=${
              hasCustomLocation ? 'nearest' : 'relevance'
            }&inStockOnly=true&limit=8`
          ),
          fetch(`/api/products?${geoParams}mode=all&discountOnly=true&inStockOnly=true&limit=6`),
        ]);

        const [catData, shopData, prodData, offersData] = await Promise.all([
          catRes.json(),
          shopRes.json(),
          prodRes.json(),
          offersRes.json(),
        ]);

        if (!active) return;
        if (catData.categories) setCategories(catData.categories);
        if (shopData.shops) setNearbyShops(shopData.shops);
        if (prodData.products) setProducts(prodData.products);
        if (offersData.products) setOfferProducts(offersData.products);
      } catch (err) {
        console.error('Failed to load home page content:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadData();
    return () => {
      active = false;
    };
  }, [currentLocation, hasCustomLocation]);

  const handleQuickAdd = (product: MarketplaceProduct, e: React.MouseEvent) => {
    e.preventDefault();
    if (product.availability === 'OUT_OF_STOCK' || product.stock <= 0) return;
    const hasDiscount =
      typeof product.discountPrice === 'number' &&
      product.discountPrice > 0 &&
      product.discountPrice < product.price;

    addItem(
      {
        productId: product._id,
        shopId: product.shopId,
        shopName: product.shopName || 'Local Shop',
        name: product.name,
        price: hasDiscount ? product.discountPrice! : product.price,
        ...(hasDiscount ? { originalPrice: product.price } : {}),
        unit: product.unit || 'piece',
        weightKg: product.weightKg || 0.5,
        imageUrl: product.images?.[0] || '/placeholder-product.svg',
      },
      1
    );
    setAddedItem(product._id);
    setTimeout(() => setAddedItem(null), 1500);
  };

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(
      searchInput.trim() ? `${searchBase}?q=${encodeURIComponent(searchInput.trim())}` : searchBase
    );
  };

  return (
    <div className="min-h-screen bg-[#f1f2f4] pb-10">
      {/* 1. Product-First Discovery Header & Active Location Selector */}
      <section className="bg-gradient-to-br from-[#042f2e] via-[#0f766e] to-[#115e59] text-white">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-200">
                {brandName} · {brandTagline}
              </p>
              <h1 className="text-xl sm:text-3xl font-black tracking-tight mt-0.5">
                Discover Local Products Across Verified Neighbourhood Stores
              </h1>
            </div>

            {/* Quick Location Strip */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white/10 border border-white/20 px-3 py-2 text-xs backdrop-blur-xs">
              <MapPin className="h-4 w-4 text-teal-200 shrink-0" />
              <div className="max-w-[200px] sm:max-w-[240px] truncate">
                {hasCustomLocation ? (
                  <span className="font-semibold">
                    {currentLocation.city || currentLocation.formattedAddress}
                  </span>
                ) : (
                  <span className="text-teal-100">Location unset (browsing all verified stores)</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowLocationModal(true)}
                data-testid="home-set-location-btn"
                className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#0f766e] hover:bg-teal-50"
              >
                {hasCustomLocation ? 'Change' : 'Set Location'}
              </button>
              <button
                type="button"
                onClick={() => void detectCurrentLocation()}
                disabled={isLocating}
                className="rounded-full border border-white/30 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/15 inline-flex items-center gap-1"
              >
                {isLocating ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Navigation className="h-3 w-3" />
                )}
                <span>GPS</span>
              </button>
              {hasCustomLocation && (
                <button
                  type="button"
                  onClick={clearLocation}
                  className="text-[11px] text-teal-200 hover:text-white underline"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Prominent Search Bar */}
          <form onSubmit={handleHeroSearch} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                data-testid="home-product-search-input"
                placeholder="Search groceries, bakery, tools, brands, SKU, or everyday essentials..."
                className="w-full rounded-full bg-white py-2.5 pl-11 pr-4 text-xs sm:text-sm text-slate-900 placeholder-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-300"
              />
            </div>
            <button
              type="submit"
              className="rounded-full bg-[#ea580c] hover:bg-orange-700 px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition-colors shrink-0"
            >
              Search Products
            </button>
          </form>

          {/* Quick Role Action Links (Cart, Orders, Profile/Login) */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-teal-100">
            <Link href={cartHref} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Cart ({totalItems})</span>
            </Link>
            <Link href={ordersHref} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">
              <Package className="h-3.5 w-3.5" />
              <span>My Orders</span>
            </Link>
            <Link href={profileHref} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">
              <User className="h-3.5 w-3.5" />
              <span>{user ? 'Profile & Addresses' : 'Sign In'}</span>
            </Link>
            <Link href={`${searchBase}?mode=all`} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">
              <Store className="h-3.5 w-3.5" />
              <span>All Verified Products</span>
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-2 sm:px-4 pt-3">
        <LocationPromptBanner className="mb-3" />
      </div>

      {/* 2. Categories Scroller */}
      <section className="max-w-7xl mx-auto px-2 sm:px-4 mb-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3 overflow-x-auto no-scrollbar">
          <div className="flex items-center space-x-4 sm:space-x-6">
            {categories.map((cat) => (
              <Link
                key={cat.slug}
                href={`${searchBase}?category=${encodeURIComponent(cat.slug)}`}
                className="flex flex-col items-center min-w-[68px] sm:min-w-[82px] group text-center shrink-0"
              >
                <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-full bg-teal-50 border border-teal-100 flex items-center justify-center text-[#0f766e] group-hover:bg-[#0f766e] group-hover:text-white transition-colors">
                  <Store className="h-5 w-5" />
                </div>
                <span className="text-[11px] font-semibold text-slate-800 group-hover:text-[#0f766e] mt-1 line-clamp-1">
                  {cat.name.split(' ')[0]}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Nearby / Featured Verified Products Grid */}
      <section className="max-w-7xl mx-auto px-2 sm:px-4 mb-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-3.5 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-full bg-orange-50 text-[#ea580c]">
                <Flame className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {hasCustomLocation ? 'Nearby Local Products' : 'Verified Store Products'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {hasCustomLocation
                    ? `Within 15 km (straight-line estimate) of ${currentLocation.city || currentLocation.formattedAddress}`
                    : 'Live catalog from verified local stores · Set location to sort by distance'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {hasCustomLocation && (
                <Link
                  href={`${searchBase}?mode=all`}
                  className="text-xs font-semibold text-slate-600 hover:text-[#0f766e]"
                >
                  All Regions →
                </Link>
              )}
              <Link
                href={`${searchBase}?mode=${hasCustomLocation ? 'nearby' : 'all'}`}
                className="bg-[#0f766e] text-white text-xs font-bold px-4 py-1.5 rounded-full hover:bg-teal-800 transition-colors"
              >
                Explore Products
              </Link>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="h-60 rounded-2xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : products.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              {products.map((prod) => (
                <ProductCard
                  key={prod._id}
                  product={prod}
                  isAdded={addedItem === prod._id}
                  onAddToCart={handleQuickAdd}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-2">
              <ShoppingBag className="mx-auto h-7 w-7 text-slate-400" />
              <p className="text-xs font-bold text-slate-800">
                {hasCustomLocation
                  ? 'No in-stock products found within 15 km of your selected location'
                  : 'No active verified products listed yet'}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {hasCustomLocation && (
                  <Link
                    href={`${searchBase}?mode=all`}
                    className="rounded-full bg-[#0f766e] px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                  >
                    Browse All Products (Beyond Nearby)
                  </Link>
                )}
                <Link
                  href="/register?role=SHOP"
                  className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Register Your Shop
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. Real Discounted Offers (Shown ONLY when real discounted items exist) */}
      {offerProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-2 sm:px-4 mb-4">
          <div className="bg-white rounded-2xl shadow-sm border border-emerald-200/70 p-3.5 sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-[#059669]" />
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">Active Store Offers</h2>
                  <p className="text-[11px] text-slate-500">
                    Real merchant-discounted prices from current inventory
                  </p>
                </div>
              </div>
              <Link
                href={`${searchBase}?mode=all&discountOnly=true`}
                className="text-xs font-bold text-[#059669] hover:underline"
              >
                See All Offers →
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {offerProducts.map((prod) => (
                <ProductCard
                  key={prod._id}
                  product={prod}
                  isAdded={addedItem === prod._id}
                  onAddToCart={handleQuickAdd}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. Recently Viewed Products (Real local browsing history only) */}
      {recentProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-2 sm:px-4 mb-4">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-3.5 sm:p-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 mb-3">
              <Clock className="h-4 w-4 text-[#0f766e]" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900">Recently Viewed</h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {recentProducts.map((prod) => (
                <ProductCard
                  key={`recent-${prod._id}`}
                  product={prod}
                  isAdded={addedItem === prod._id}
                  onAddToCart={handleQuickAdd}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 6. Verified Local Stores + Map */}
      <section className="max-w-7xl mx-auto px-2 sm:px-4 mb-4 space-y-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-3.5 sm:p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {hasCustomLocation ? 'Nearby Verified Stores' : 'Verified Neighbourhood Stores'}
              </h2>
              <p className="text-xs text-slate-500">
                Shop-first browsing remains available alongside product search
              </p>
            </div>
            <Link href={shopsBase} className="text-xs font-bold text-[#0f766e] hover:underline">
              Explore All Stores <ChevronRight className="inline h-3.5 w-3.5" />
            </Link>
          </div>

          {nearbyShops.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {nearbyShops.map((shop) => (
                <Link
                  key={shop._id}
                  href={`${shopsBase}/${shop._id}`}
                  className="rounded-2xl border border-slate-200/80 p-3.5 hover:border-[#0f766e] hover:shadow-md transition-all group flex flex-col justify-between bg-white"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-sm text-slate-900 group-hover:text-[#0f766e] line-clamp-1">
                          {shop.businessName}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">{shop.category}</p>
                      </div>
                      {shop.verificationStatus === 'VERIFIED' && (
                        <span className="bg-teal-50 text-[#0f766e] border border-teal-200 text-[10px] font-bold px-1.5 py-0.5 rounded-full inline-flex items-center gap-0.5 shrink-0">
                          <CheckCircle className="h-2.5 w-2.5 fill-[#0f766e] text-white" />
                          <span>Verified</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-1 mt-2 flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                      <span>{shop.address || shop.location?.formattedAddress}</span>
                    </p>
                  </div>

                  <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="text-slate-600 font-medium">
                      {typeof shop.distanceKm === 'number'
                        ? `~${shop.distanceKm.toFixed(1)} km est.`
                        : typeof shop.rating === 'number' && (shop.reviewCount || 0) > 0
                        ? `${shop.rating.toFixed(1)} ★ (${shop.reviewCount})`
                        : 'No ratings yet'}
                    </span>
                    <span className="font-bold text-[#0f766e]">
                      {typeof shop.rating === 'number' && (shop.reviewCount || 0) > 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-emerald-700 mr-2">
                          <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" />
                          {shop.rating.toFixed(1)}
                        </span>
                      ) : null}
                      Visit Store →
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
              <p className="font-bold text-slate-800">
                No verified stores found within the current filter
              </p>
              <Link href={shopsBase} className="inline-block mt-2 font-bold text-[#0f766e] hover:underline">
                View All Verified Stores →
              </Link>
            </div>
          )}

          {nearbyShops.length > 0 && (
            <div className="mt-4 h-64 sm:h-72 rounded-xl overflow-hidden border border-slate-200">
              <ShopMap
                shops={nearbyShops}
                userLocation={
                  hasCustomLocation
                    ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude }
                    : undefined
                }
                height="100%"
              />
            </div>
          )}
        </div>
      </section>

      {showLocationModal && (
        <LocationPicker
          initialLocation={currentLocation}
          title="Set Shopping & Delivery Location"
          onConfirm={(loc) => {
            setCurrentLocation(loc);
            setShowLocationModal(false);
          }}
          onClose={() => setShowLocationModal(false)}
        />
      )}
    </div>
  );
}
