'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocation } from '@/context/LocationContext';
import { useCart } from '@/context/CartContext';
import { LocationPromptBanner } from '@/components/maps/LocationPromptBanner';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { ProductCard, MarketplaceProduct } from '@/components/customer/ProductCard';
import {
  Search,
  ShoppingBag,
  MapPin,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Compass,
  Globe,
  AlertCircle,
} from 'lucide-react';

function ProductSearchContent() {
  const searchParams = useSearchParams();
  const initialCategory = searchParams.get('category') || 'all';
  const initialQuery = searchParams.get('q') || '';
  const initialMode = searchParams.get('mode');
  const initialShopId = searchParams.get('shopId') || '';
  const initialDiscountOnly = searchParams.get('discountOnly') === 'true';

  const { currentLocation, hasCustomLocation, setCurrentLocation } = useLocation();
  const { addItem } = useCart();

  const [queryInput, setQueryInput] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [shopId, setShopId] = useState(initialShopId);
  const [brand, setBrand] = useState('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [discountOnly, setDiscountOnly] = useState(initialDiscountOnly);
  const [mode, setMode] = useState<'nearby' | 'all'>(
    initialMode === 'all' ? 'all' : initialMode === 'nearby' ? 'nearby' : hasCustomLocation ? 'nearby' : 'all'
  );
  const userToggledModeRef = useRef(Boolean(initialMode));
  const [radiusKm, setRadiusKm] = useState<number>(15);
  const [sortBy, setSortBy] = useState<'relevance' | 'nearest' | 'price_asc' | 'price_desc' | 'rating'>('relevance');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1);

  const [categories, setCategories] = useState<any[]>([]);
  const [availableBrands, setAvailableBrands] = useState<string[]>([]);
  const [filterableAttrs, setFilterableAttrs] = useState<any[]>([]);
  const [attrFilters, setAttrFilters] = useState<Record<string, string>>({});
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [addedItem, setAddedItem] = useState<string | null>(null);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Sync default mode once LocationContext hydrates from localStorage unless URL/user chose explicitly
  useEffect(() => {
    if (!initialMode && !userToggledModeRef.current) {
      setMode(hasCustomLocation ? 'nearby' : 'all');
    }
  }, [hasCustomLocation, initialMode]);

  // Sync URL query params if navigation changes them
  useEffect(() => {
    const q = searchParams.get('q') || '';
    const cat = searchParams.get('category') || 'all';
    const sId = searchParams.get('shopId') || '';
    const m = searchParams.get('mode');
    const disc = searchParams.get('discountOnly') === 'true';
    setQueryInput(q);
    setDebouncedQuery(q);
    setCategory(cat);
    setAttrFilters({});
    setShopId(sId);
    setDiscountOnly(disc);
    if (m === 'all' || m === 'nearby') setMode(m);
    setPage(1);
  }, [searchParams]);

  // Debounce search text
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(queryInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [queryInput]);

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((d) => {
        if (d.categories) setCategories(d.categories);
      })
      .catch(() => {});
  }, []);

  const loadProducts = async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++requestSeqRef.current;

    try {
      setLoading(true);
      setFetchError('');
      const params = new URLSearchParams();
      params.set('mode', mode);
      params.set('sort', sortBy);
      params.set('page', String(page));
      params.set('limit', '12');

      if (hasCustomLocation) {
        params.set('lat', String(currentLocation.latitude));
        params.set('lng', String(currentLocation.longitude));
        params.set('radius', String(radiusKm));
      }
      if (debouncedQuery.trim()) params.set('search', debouncedQuery.trim());
      if (category !== 'all') params.set('categoryId', category);
      if (shopId) params.set('shopId', shopId);
      if (brand !== 'all') params.set('brand', brand);
      if (minPrice.trim()) params.set('minPrice', minPrice.trim());
      if (maxPrice.trim()) params.set('maxPrice', maxPrice.trim());
      if (inStockOnly) params.set('inStockOnly', 'true');
      if (discountOnly) params.set('discountOnly', 'true');
      for (const [ak, av] of Object.entries(attrFilters)) {
        if (av.trim()) params.set(`attr_${ak}`, av.trim());
      }

      const res = await fetch(`/api/products?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = await res.json();
      if (seq !== requestSeqRef.current || controller.signal.aborted) return;

      if (!res.ok) {
        setFetchError(data.error || 'Failed to search products');
        setProducts([]);
        setTotal(0);
        setTotalPages(0);
        return;
      }

      setProducts(Array.isArray(data.products) ? data.products : []);
      setTotal(Number(data.total || 0));
      setTotalPages(Number(data.totalPages || 0));
      if (Array.isArray(data.availableBrands)) {
        setAvailableBrands(data.availableBrands);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted || seq !== requestSeqRef.current) {
        return;
      }
      setFetchError('Network error while fetching verified catalog');
    } finally {
      if (seq === requestSeqRef.current && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!category || category === 'all') {
      setFilterableAttrs([]);
      setAttrFilters({});
      return;
    }
    fetch(`/api/categories/${encodeURIComponent(category)}/attributes`)
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d.attributes)
          ? d.attributes.filter((a: any) => a.filterable && a.isActive)
          : [];
        setFilterableAttrs(list);
      })
      .catch(() => setFilterableAttrs([]));
  }, [category]);

  useEffect(() => {
    void loadProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentLocation,
    hasCustomLocation,
    mode,
    radiusKm,
    debouncedQuery,
    category,
    attrFilters,
    shopId,
    brand,
    minPrice,
    maxPrice,
    inStockOnly,
    discountOnly,
    sortBy,
    page,
  ]);

  const handleAddToCart = (product: MarketplaceProduct, e: React.MouseEvent) => {
    e.preventDefault();
    if (product.availability === 'OUT_OF_STOCK' || product.stock <= 0) return;
    const hasDiscount =
      typeof product.discountPrice === 'number' &&
      product.discountPrice > 0 &&
      product.discountPrice < product.price;

    addItem({
      productId: product._id,
      shopId: product.shopId,
      shopName: product.shopName || 'Local Shop',
      name: product.name,
      price: hasDiscount ? product.discountPrice! : product.price,
      ...(hasDiscount ? { originalPrice: product.price } : {}),
      unit: product.unit || 'piece',
      weightKg: product.weightKg || 0.5,
      imageUrl: product.images?.[0] || '/placeholder-product.svg',
    });

    setAddedItem(product._id);
    setTimeout(() => setAddedItem(null), 1500);
  };

  const resetAllFilters = () => {
    setQueryInput('');
    setDebouncedQuery('');
    setCategory('all');
    setShopId('');
    setBrand('all');
    setMinPrice('');
    setMaxPrice('');
    setInStockOnly(false);
    setDiscountOnly(false);
    setSortBy('relevance');
    setPage(1);
  };

  return (
    <div className="min-h-screen bg-[#f1f2f4] pb-12">
      {/* Category Strip */}
      <div className="bg-white border-b border-slate-200 shadow-sm sticky top-[57px] md:top-[65px] z-30">
        <div className="max-w-7xl mx-auto px-2 py-2 overflow-x-auto no-scrollbar flex items-center space-x-2">
          <button
            type="button"
            onClick={() => {
              setCategory('all');
              setPage(1);
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 transition-colors ${
              category === 'all'
                ? 'bg-[#0f766e] text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All Categories
          </button>
          {categories.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => {
                setCategory(c.slug);
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 transition-colors ${
                category === c.slug
                  ? 'bg-[#0f766e] text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-2 sm:px-4 py-3 sm:py-4 space-y-3">
        <LocationPromptBanner />

        {/* Search, Nearby vs All Mode & Filter Controls */}
        <div className="bg-white rounded-2xl p-3 sm:p-4 border border-slate-200/80 shadow-sm space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            {/* Inline Search */}
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                data-testid="search-page-input"
                placeholder="Search products, brands, SKUs, or categories..."
                className="w-full rounded-full border border-slate-300 bg-slate-50 py-2 pl-10 pr-4 text-xs sm:text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Discovery Mode Toggle: Nearby vs All Products */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex rounded-full border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  data-testid="mode-nearby-btn"
                  onClick={() => {
                    if (!hasCustomLocation) setShowLocationModal(true);
                    userToggledModeRef.current = true;
                    setMode('nearby');
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-bold transition-colors ${
                    mode === 'nearby'
                      ? 'bg-[#0f766e] text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5" />
                  <span>Nearby ({radiusKm} km)</span>
                </button>
                <button
                  type="button"
                  data-testid="mode-all-btn"
                  onClick={() => {
                    userToggledModeRef.current = true;
                    setMode('all');
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-bold transition-colors ${
                    mode === 'all'
                      ? 'bg-[#0f766e] text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>All Products</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowLocationModal(true)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <MapPin className="h-3.5 w-3.5 text-[#ea580c]" />
                <span>{hasCustomLocation ? currentLocation.city || 'Change Area' : 'Set Area'}</span>
              </button>
            </div>
          </div>

          {/* Filter & Sort Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-bold text-slate-600">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Filters:</span>
              </span>

              {mode === 'nearby' && hasCustomLocation && (
                <select
                  aria-label="Discovery radius"
                  value={radiusKm}
                  onChange={(e) => {
                    setRadiusKm(Number(e.target.value));
                    setPage(1);
                  }}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 font-semibold text-slate-800"
                >
                  <option value={5}>Within 5 km</option>
                  <option value={10}>Within 10 km</option>
                  <option value={15}>Within 15 km</option>
                  <option value={30}>Within 30 km</option>
                  <option value={50}>Within 50 km</option>
                </select>
              )}

              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e: any) => {
                  setSortBy(e.target.value);
                  setPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 font-semibold text-slate-800"
              >
                <option value="relevance">Sort: Relevance</option>
                {hasCustomLocation && <option value="nearest">Nearest Store (est.)</option>}
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="rating">Store Rating</option>
              </select>

              {availableBrands.length > 0 && (
                <select
                  aria-label="Brand filter"
                  value={brand}
                  onChange={(e) => {
                    setBrand(e.target.value);
                    setPage(1);
                  }}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 font-semibold text-slate-800"
                >
                  <option value="all">All Brands</option>
                  {availableBrands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  placeholder="Min ₹"
                  value={minPrice}
                  onChange={(e) => {
                    setMinPrice(e.target.value);
                    setPage(1);
                  }}
                  className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1"
                />
                <span className="text-slate-400">-</span>
                <input
                  type="number"
                  min={0}
                  placeholder="Max ₹"
                  value={maxPrice}
                  onChange={(e) => {
                    setMaxPrice(e.target.value);
                    setPage(1);
                  }}
                  className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1"
                />
              </div>

              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => {
                    setInStockOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="rounded border-slate-300"
                />
                <span>In Stock</span>
              </label>

              {filterableAttrs.map((attr) =>
                attr.allowedValues?.length > 0 ? (
                  <select
                    key={attr.attributeKey}
                    value={attrFilters[attr.attributeKey] || ''}
                    onChange={(e) => {
                      setAttrFilters((prev) => ({ ...prev, [attr.attributeKey]: e.target.value }));
                      setPage(1);
                    }}
                    className="bg-emerald-50 border border-[#A3B8A5] rounded-lg px-2 py-1 font-semibold text-[#14532D]"
                    data-testid={`attr-filter-${attr.attributeKey}`}
                  >
                    <option value="">All {attr.labelEn}</option>
                    {attr.allowedValues.map((opt: string) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    key={attr.attributeKey}
                    type="text"
                    placeholder={attr.labelEn}
                    value={attrFilters[attr.attributeKey] || ''}
                    onChange={(e) => {
                      setAttrFilters((prev) => ({ ...prev, [attr.attributeKey]: e.target.value }));
                      setPage(1);
                    }}
                    className="w-28 bg-emerald-50 border border-[#A3B8A5] rounded-lg px-2 py-1 text-xs"
                    data-testid={`attr-filter-${attr.attributeKey}`}
                  />
                )
              )}

              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={discountOnly}
                  onChange={(e) => {
                    setDiscountOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="rounded border-slate-300"
                />
                <span>Offers</span>
              </label>

              {shopId && (
                <button
                  type="button"
                  onClick={() => {
                    setShopId('');
                    setPage(1);
                  }}
                  className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-1 text-[11px] font-bold text-[#0f766e]"
                >
                  Clear Store Filter ×
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <span data-testid="search-results-count" className="text-slate-500 font-medium">
                <strong className="text-slate-900">{total}</strong> product{total === 1 ? '' : 's'}
              </span>
              <div className="flex border border-slate-200 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 ${viewMode === 'grid' ? 'bg-[#0f766e] text-white' : 'bg-white text-slate-600'}`}
                  title="Grid View"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 ${viewMode === 'list' ? 'bg-[#0f766e] text-white' : 'bg-white text-slate-600'}`}
                  title="List View"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            {mode === 'all'
              ? 'All-products discovery includes distant verified stores beyond your nearby radius. Distance alone does not guarantee route delivery.'
              : 'Distances shown are straight-line estimates. Delivery partner 5–7 km residential locality rules apply independently during checkout fulfilment.'}
          </p>
        </div>

        {/* Error State */}
        {fetchError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-center justify-between text-xs text-rose-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{fetchError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadProducts()}
              className="rounded-full bg-rose-600 px-3 py-1 font-bold text-white"
            >
              Retry
            </button>
          </div>
        )}

        {/* Product Results */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-200 p-3 animate-pulse h-64" />
            ))}
          </div>
        ) : products.length > 0 ? (
          <>
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5'
                  : 'space-y-2.5'
              }
            >
              {products.map((prod) => (
                <ProductCard
                  key={prod._id}
                  product={prod}
                  variant={viewMode}
                  isAdded={addedItem === prod._id}
                  onAddToCart={handleAddToCart}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between rounded-2xl bg-white border border-slate-200 px-4 py-3 text-xs">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3.5 py-1.5 font-semibold text-slate-700 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Previous</span>
                </button>
                <span className="font-semibold text-slate-600">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3.5 py-1.5 font-semibold text-slate-700 disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
            <ShoppingBag className="mx-auto h-8 w-8 text-slate-400" />
            <p className="font-bold text-slate-800">No matching products found</p>
            <p className="text-xs text-slate-500">
              {mode === 'nearby'
                ? 'Product not found? Request it from nearby shops, or try switching to All Products.'
                : 'Product not found? Request it from nearby shops.'}
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Link
                href={`/customer/requests?q=${encodeURIComponent(queryInput.trim())}`}
                data-testid="search-empty-request-product-btn"
                className="bg-[#F97316] text-white px-4 py-1.5 rounded-full text-xs font-bold hover:bg-orange-600"
              >
                Request Product
              </Link>
              {mode === 'nearby' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('all');
                    setPage(1);
                  }}
                  className="rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white"
                >
                  Switch to All Products
                </button>
              )}
              <button
                type="button"
                onClick={resetAllFilters}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Reset Filters
              </button>
            </div>
          </div>
        )}
      </div>

      {showLocationModal && (
        <LocationPicker
          initialLocation={currentLocation}
          title="Set Search Reference Location"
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

export default function ProductSearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-slate-500 text-xs">
          Loading product catalog...
        </div>
      }
    >
      <ProductSearchContent />
    </Suspense>
  );
}
