'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import { useLocation } from '@/context/LocationContext';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { DeliveryType, PaymentMethod } from '@/types/order';
import {
  ShoppingBag,
  MapPin,
  ShieldCheck,
  Loader2,
  Plus,
  Minus,
  Zap,
  CreditCard,
  Banknote,
  Store,
  AlertTriangle,
  Package,
} from 'lucide-react';

export default function CartCheckoutPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { items, updateQuantity, removeItem, clearCart, subtotal, getShopsInCart } = useCart();
  const { currentLocation, hasCustomLocation, setCurrentLocation } = useLocation();
  const [houseNameOrNumber, setHouseNameOrNumber] = useState('');
  const [landmarkNote, setLandmarkNote] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [locationConfirmed, setLocationConfirmed] = useState(true);

  const [deliveryType, setDeliveryType] = useState<DeliveryType>('STANDARD');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('DEMO_ONLINE');
  const [tipRupees, setTipRupees] = useState<number>(0);
  const [customTipText, setCustomTipText] = useState<string>('');
  const [liveQuote, setLiveQuote] = useState<any>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [error, setError] = useState('');
  const [shopMetaMap, setShopMetaMap] = useState<Record<string, { minOrderAmount: number }>>({});
  const [feeRules, setFeeRules] = useState({
    baseDeliveryFee: 35,
    expressDeliveryFee: 70,
    urgentMinFee: 50,
    urgentMaxFee: 100,
    platformCommissionPercent: 5,
    firstOrderFreeDeliveryEnabled: false,
    freeDeliveryAboveSubtotalEnabled: false,
    freeDeliveryThresholdRupees: 100,
    tipSuggestionsRupees: [10, 20, 30, 50],
  });

  useEffect(() => {
    fetch('/api/admin/business-rules')
      .then((r) => r.json())
      .then((d) => {
        if (d.rules) {
          setFeeRules({
            baseDeliveryFee: d.rules.baseDeliveryFee ?? 35,
            expressDeliveryFee: d.rules.expressDeliveryFee ?? 70,
            urgentMinFee: d.rules.urgentMinFee ?? 50,
            urgentMaxFee: d.rules.urgentMaxFee ?? 100,
            platformCommissionPercent: d.rules.platformCommissionPercent ?? 5,
            firstOrderFreeDeliveryEnabled: Boolean(d.rules.firstOrderFreeDeliveryEnabled),
            freeDeliveryAboveSubtotalEnabled: Boolean(d.rules.freeDeliveryAboveSubtotalEnabled),
            freeDeliveryThresholdRupees: d.rules.freeDeliveryThresholdRupees ?? 100,
            tipSuggestionsRupees: Array.isArray(d.rules.tipSuggestionsRupees)
              ? d.rules.tipSuggestionsRupees
              : [10, 20, 30, 50],
          });
        }
      })
      .catch(() => {});
  }, []);

  const shopsInCart = getShopsInCart();
  const shopIdsKey = shopsInCart.map((s) => s.shopId).sort().join(',');

  useEffect(() => {
    if (!shopIdsKey) return;
    let active = true;
    Promise.all(
      shopIdsKey.split(',').map(async (sid) => {
        try {
          const r = await fetch(`/api/shops/${sid}`);
          const d = await r.json();
          return [sid, { minOrderAmount: Number(d?.shop?.minOrderAmount || 0) }] as const;
        } catch {
          return [sid, { minOrderAmount: 0 }] as const;
        }
      })
    ).then((entries) => {
      if (!active) return;
      const next: Record<string, { minOrderAmount: number }> = {};
      for (const [k, v] of entries) next[k] = v;
      setShopMetaMap(next);
    });
    return () => {
      active = false;
    };
  }, [shopIdsKey]);

  useEffect(() => {
    if (items.length === 0) {
      setLiveQuote(null);
      return;
    }
    let active = true;
    setQuoteLoading(true);
    fetch('/api/pricing/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        deliveryType,
        tipRupees,
        deliveryLocation:
          hasCustomLocation && (currentLocation.latitude || currentLocation.longitude)
            ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude }
            : undefined,
      }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (d?.quote) setLiveQuote(d.quote);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setQuoteLoading(false);
      });
    return () => {
      active = false;
    };
  }, [items, deliveryType, tipRupees, hasCustomLocation, currentLocation.latitude, currentLocation.longitude]);

  const baseDeliveryPerCheckout =
    deliveryType === 'EXPRESS'
      ? feeRules.expressDeliveryFee
      : deliveryType === 'URGENT'
      ? feeRules.urgentMinFee
      : feeRules.baseDeliveryFee;
  const fallbackDeliveryFee = baseDeliveryPerCheckout;
  const fallbackPlatformFee = 0;
  const quotedSubtotalRupees = liveQuote
    ? liveQuote.qualifyingSubtotalPaise / 100
    : subtotal;
  const quotedOriginalDeliveryRupees = liveQuote
    ? liveQuote.originalDeliveryFeePaise / 100
    : fallbackDeliveryFee;
  const quotedDiscountRupees = liveQuote
    ? liveQuote.deliveryDiscountPaise / 100
    : 0;
  const quotedDeliveryFeeRupees = liveQuote
    ? liveQuote.customerDeliveryFeePaise / 100
    : fallbackDeliveryFee;
  const quotedAdditionalPickupRupees = liveQuote
    ? (liveQuote.additionalPickupFeePaise || 0) / 100
    : 0;
  const quotedPackagingRupees = liveQuote
    ? (liveQuote.packagingFeePaise || 0) / 100
    : 0;
  const quotedSmallOrderRupees = liveQuote
    ? (liveQuote.smallOrderFeePaise || 0) / 100
    : 0;
  const quotedPlatformFeeRupees = liveQuote
    ? liveQuote.platformFeePaise / 100
    : fallbackPlatformFee;
  const quotedTipRupees = liveQuote ? liveQuote.tipPaise / 100 : tipRupees;
  const estimatedTotal = liveQuote
    ? liveQuote.grandTotalPaise / 100
    : subtotal + fallbackDeliveryFee + fallbackPlatformFee + tipRupees;

  const minOrderViolations = shopsInCart.filter((group) => {
    const minAmt = shopMetaMap[group.shopId]?.minOrderAmount || 0;
    return minAmt > 0 && group.shopSubtotal < minAmt;
  });

  const handleCheckout = async () => {
    if (!user) {
      router.push('/login?redirect=/cart');
      return;
    }

    if (items.length === 0) return;

    if (!hasCustomLocation || (!currentLocation.city && currentLocation.latitude === 0 && currentLocation.longitude === 0)) {
      setError('Select or detect your delivery location before placing your order.');
      setShowLocationModal(true);
      return;
    }

    if (!locationConfirmed) {
      setError('Please confirm your delivery address and map location before placing your order.');
      return;
    }

    if (minOrderViolations.length > 0) {
      const first = minOrderViolations[0];
      const reqMin = shopMetaMap[first.shopId]?.minOrderAmount || 0;
      setError(
        `${first.shopName} sets a shop minimum order of ₹${reqMin} (current subtotal ₹${first.shopSubtotal}).`
      );
      return;
    }

    setError('');
    setPlacingOrder(true);

    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `ck-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          idempotencyKey,
          items,
          deliveryLocation: {
            ...currentLocation,
            formattedAddress: currentLocation.formattedAddress || currentLocation.city || 'Delivery Location',
            city: currentLocation.city || 'Local Area',
            landmark: landmarkNote.trim() || currentLocation.landmark || '',
          },
          locationConfirmed,
          deliveryHouseNameOrNumber: houseNameOrNumber.trim() || undefined,
          deliveryInstructions: deliveryInstructions.trim() || undefined,
          deliveryType,
          paymentMethod,
          tipRupees,
          ...(liveQuote?.pricingRuleVersion ? { expectedRuleVersion: liveQuote.pricingRuleVersion } : {}),
          ...(typeof liveQuote?.grandTotalPaise === 'number'
            ? { expectedGrandTotalPaise: liveQuote.grandTotalPaise }
            : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to place order');
        setPlacingOrder(false);
        return;
      }

      clearCart();
      const firstOrderId = data.orders?.[0]?._id || data.orderIds?.[0];
      if (firstOrderId) {
        router.push(`/orders/${firstOrderId}`);
      } else {
        router.push('/customer/dashboard');
      }
    } catch (err: any) {
      setError(err.message || 'Checkout failed. Please try again.');
      setPlacingOrder(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="min-h-[70vh] bg-[#f1f2f4] flex flex-col items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-md w-full text-center shadow-sm">
          <div className="h-20 w-20 bg-teal-50 text-[#0f766e] rounded-full flex items-center justify-center mx-auto mb-4">
            <ShoppingBag className="h-10 w-10" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Your Cart is Empty</h1>
          <p className="text-xs text-slate-500 mt-1 mb-6">
            Add products from one or more verified neighbourhood shops — no platform minimum order.
          </p>
          <Link
            href="/search"
            className="w-full inline-block bg-[#0f766e] hover:bg-teal-800 text-white font-bold py-3 rounded-full text-xs shadow-sm transition-colors"
          >
            Discover Products
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] pb-28 md:pb-12">
      <div className="max-w-7xl mx-auto px-2 sm:px-4 py-3 sm:py-6">
        {error && (
          <div
            data-testid="checkout-error-banner"
            className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700 flex items-center gap-2"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column */}
          <div className="lg:col-span-8 space-y-4">
            {/* Delivery Address */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2.5 text-xs min-w-0">
                <MapPin className="h-4 w-4 text-[#0f766e] shrink-0" />
                <div className="leading-tight min-w-0">
                  <span className="text-slate-500 font-medium">Deliver to: </span>
                  <strong className="text-slate-900 font-bold">
                    {hasCustomLocation
                      ? `${currentLocation.city || 'Selected Area'}${
                          currentLocation.postalCode ? ` - ${currentLocation.postalCode}` : ''
                        }`
                      : 'Delivery location not set yet'}
                  </strong>
                  <p className="text-[11px] text-slate-500 truncate max-w-sm sm:max-w-md mt-0.5">
                    {hasCustomLocation
                      ? currentLocation.formattedAddress
                      : 'Select your delivery location so NammaPete can validate store distance and fulfilment.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="cart-change-location-btn"
                onClick={() => setShowLocationModal(true)}
                className="text-[#0f766e] border border-[#0f766e] px-4 py-1.5 rounded-full text-xs font-bold hover:bg-teal-50 shrink-0 transition-colors"
              >
                {hasCustomLocation ? 'Change' : 'Select Location'}
              </button>
            </div>

            {/* Village-Friendly Address Details & Location Confirmation Notice */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={houseNameOrNumber}
                  onChange={(e) => setHouseNameOrNumber(e.target.value)}
                  placeholder="House Name / Number (optional)"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#0f766e]"
                />
                <input
                  type="text"
                  value={landmarkNote}
                  onChange={(e) => setLandmarkNote(e.target.value)}
                  placeholder="Nearby Landmark (e.g. Near Temple / Bus Stop)"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#0f766e]"
                />
              </div>
              <input
                type="text"
                value={deliveryInstructions}
                onChange={(e) => setDeliveryInstructions(e.target.value)}
                placeholder="Delivery instructions for partner (optional)"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#0f766e]"
              />
              <label className="flex items-start gap-2.5 rounded-xl bg-amber-50/70 border border-amber-200 p-3 text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="confirm-delivery-location-checkbox"
                  checked={locationConfirmed}
                  onChange={(e) => setLocationConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#14532D] shrink-0"
                />
                <span className="space-y-1 leading-relaxed">
                  <span className="block font-semibold text-slate-900">
                    Please confirm your delivery address and map location. Your delivery partner will use this location to deliver your order. Incorrect location information may cause delivery delays or require additional assistance.
                  </span>
                  <span className="block text-slate-600">
                    ದಯವಿಟ್ಟು ನಿಮ್ಮ ವಿತರಣಾ ವಿಳಾಸ ಮತ್ತು ನಕ್ಷೆಯಲ್ಲಿನ ಸ್ಥಳವನ್ನು ಖಚಿತಪಡಿಸಿ. ನಿಮ್ಮ ಆರ್ಡರ್ ಅನ್ನು ತಲುಪಿಸಲು ವಿತರಣಾ ಪಾಲುದಾರರು ಈ ಸ್ಥಳವನ್ನು ಬಳಸುತ್ತಾರೆ. ತಪ್ಪಾದ ಸ್ಥಳದ ಮಾಹಿತಿಯಿಂದ ವಿತರಣೆ ವಿಳಂಬವಾಗಬಹುದು.
                  </span>
                </span>
              </label>
            </div>

            {/* Store-Grouped Cart Items */}
            <div className="space-y-3">
              {shopsInCart.map((group) => {
                const shopMinOrder = shopMetaMap[group.shopId]?.minOrderAmount || 0;
                const belowMin = shopMinOrder > 0 && group.shopSubtotal < shopMinOrder;

                return (
                  <div
                    key={group.shopId}
                    data-testid={`cart-shop-group-${group.shopId}`}
                    className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden"
                  >
                    <div className="p-3 sm:px-4 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900">
                        <Store className="h-4 w-4 text-[#0f766e]" />
                        <span>{group.shopName}</span>
                      </div>
                      <span className="font-semibold text-slate-600">
                        Store Subtotal: <strong className="text-slate-900">₹{group.shopSubtotal}</strong>
                      </span>
                    </div>

                    {belowMin && (
                      <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] font-semibold text-amber-900">
                        Shop minimum order is ₹{shopMinOrder}. Add ₹{shopMinOrder - group.shopSubtotal} more from this shop to check out.
                      </div>
                    )}

                    <div className="divide-y divide-slate-100">
                      {group.items.map((item) => {
                        const hasRealDiscount =
                          typeof item.originalPrice === 'number' &&
                          item.originalPrice > item.price;
                        const discountPct = hasRealDiscount
                          ? Math.round(((item.originalPrice! - item.price) / item.originalPrice!) * 100)
                          : 0;
                        const hasImage = Boolean(
                          item.imageUrl && item.imageUrl !== '/placeholder-product.svg'
                        );

                        return (
                          <div key={item.productId} className="p-3.5 sm:p-4 flex gap-3 sm:gap-4 items-start">
                            <div className="h-20 w-20 bg-slate-50 rounded-xl border border-slate-100 p-1 shrink-0 flex items-center justify-center">
                              {hasImage ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className="h-full w-full object-contain"
                                />
                              ) : (
                                <Package className="h-7 w-7 text-slate-300" />
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <Link
                                href={`/products/${item.productId}`}
                                className="font-bold text-xs sm:text-sm text-slate-900 hover:text-[#0f766e] line-clamp-1"
                              >
                                {item.name}
                              </Link>
                              <p className="text-[11px] text-slate-500">
                                Unit: ₹{item.price} / {item.unit}
                              </p>

                              <div className="flex items-baseline space-x-2 mt-1">
                                <span className="text-sm sm:text-base font-extrabold text-slate-900">
                                  ₹{item.price * item.quantity}
                                </span>
                                {hasRealDiscount && (
                                  <>
                                    <span className="text-xs text-slate-400 line-through">
                                      ₹{item.originalPrice! * item.quantity}
                                    </span>
                                    <span className="text-xs font-bold text-[#059669]">
                                      {discountPct}% Off
                                    </span>
                                  </>
                                )}
                              </div>

                              <div className="flex items-center space-x-4 mt-2.5">
                                <div className="flex items-center border border-slate-200 rounded-full overflow-hidden">
                                  <button
                                    type="button"
                                    aria-label="Decrease quantity"
                                    onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                                    className="px-2.5 py-1 text-slate-600 hover:bg-slate-100 text-xs"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <span className="px-3 py-0.5 text-xs font-bold text-slate-900 border-x border-slate-200">
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label="Increase quantity"
                                    onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                                    className="px-2.5 py-1 text-slate-600 hover:bg-slate-100 text-xs"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => removeItem(item.productId)}
                                  className="text-xs font-bold text-slate-500 hover:text-rose-600 uppercase"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Delivery Method Selection */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3">
              <h2 className="font-bold text-xs uppercase tracking-wider text-slate-600 flex items-center space-x-1.5">
                <Zap className="h-3.5 w-3.5 text-[#0f766e]" />
                <span>Delivery Option (Subject to Route Capacity)</span>
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label
                  onClick={() => setDeliveryType('STANDARD')}
                  data-testid="delivery-option-standard"
                  className={`border rounded-xl p-3 cursor-pointer transition-all flex flex-col justify-between ${
                    deliveryType === 'STANDARD'
                      ? 'border-[#0f766e] bg-teal-50/50 ring-1 ring-[#0f766e]'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-bold text-slate-900 block">Standard Pooled Delivery</span>
                      <span className="text-[11px] text-slate-500 mt-0.5 block">
                        Matched along compatible commuter trips. Eligible for delivery promos.
                      </span>
                    </div>
                    <input
                      type="radio"
                      name="deliveryType"
                      checked={deliveryType === 'STANDARD'}
                      onChange={() => setDeliveryType('STANDARD')}
                      className="text-[#0f766e] mt-0.5"
                    />
                  </div>
                  <div className="mt-2 pt-1 border-t border-slate-100 flex items-center justify-between font-bold">
                    <span className="text-[#059669]">Per compatible checkout</span>
                    <span className="text-[10px] text-teal-700 bg-teal-100 px-2 py-0.5 rounded-full">
                      Standard
                    </span>
                  </div>
                </label>

                <label
                  onClick={() => setDeliveryType('EXPRESS')}
                  data-testid="delivery-option-express"
                  className={`border rounded-xl p-3 cursor-pointer transition-all flex flex-col justify-between ${
                    deliveryType === 'EXPRESS'
                      ? 'border-[#0f766e] bg-teal-50/50 ring-1 ring-[#0f766e]'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-bold text-slate-900 block">Fast Priority Delivery</span>
                      <span className="text-[11px] text-slate-500 mt-0.5 block">
                        Prioritized during partner matching when capacity is available.
                      </span>
                    </div>
                    <input
                      type="radio"
                      name="deliveryType"
                      checked={deliveryType === 'EXPRESS'}
                      onChange={() => setDeliveryType('EXPRESS')}
                      className="text-[#0f766e] mt-0.5"
                    />
                  </div>
                  <div className="mt-2 pt-1 border-t border-slate-100 flex items-center justify-between font-bold">
                    <span className="text-slate-800">Distance-based · Per checkout</span>
                    <span className="text-[10px] text-orange-800 bg-orange-100 px-2 py-0.5 rounded-full">
                      Priority
                    </span>
                  </div>
                </label>

                <label
                  onClick={() => setDeliveryType('URGENT')}
                  data-testid="delivery-option-urgent"
                  className={`border rounded-xl p-3 cursor-pointer transition-all flex flex-col justify-between ${
                    deliveryType === 'URGENT'
                      ? 'border-rose-600 bg-rose-50/50 ring-1 ring-rose-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-bold text-slate-900 block">Urgent Dedicated Trip</span>
                      <span className="text-[11px] text-slate-500 mt-0.5 block">
                        Single-partner non-pooled run when a verified local partner covers your area.
                      </span>
                    </div>
                    <input
                      type="radio"
                      name="deliveryType"
                      checked={deliveryType === 'URGENT'}
                      onChange={() => setDeliveryType('URGENT')}
                      className="text-rose-600 mt-0.5"
                    />
                  </div>
                  <div className="mt-2 pt-1 border-t border-slate-100 flex items-center justify-between font-bold">
                    <span className="text-rose-700">
                      ₹{feeRules.urgentMinFee}–₹{feeRules.urgentMaxFee} / journey
                    </span>
                    <span className="text-[10px] text-rose-800 bg-rose-100 px-2 py-0.5 rounded-full">
                      Dedicated
                    </span>
                  </div>
                </label>
              </div>
              {deliveryType === 'URGENT' && (
                <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  Urgent Dedicated orders cannot share pooled batches and exclude free-delivery promos. Checkout verifies an active approved partner covers your residential locality.
                </p>
              )}
            </div>

            {/* Optional Partner Tip */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-xs uppercase tracking-wider text-slate-600">
                    Optional Delivery Partner Tip
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    100% of any tip goes to your assigned delivery partner. Does not count toward free-delivery thresholds.
                  </p>
                </div>
                {tipRupees > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTipRupees(0);
                      setCustomTipText('');
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:underline"
                  >
                    Clear Tip
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {feeRules.tipSuggestionsRupees.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      setTipRupees(amt);
                      setCustomTipText(String(amt));
                    }}
                    className={`rounded-full px-3.5 py-1.5 font-bold border transition-colors ${
                      tipRupees === amt
                        ? 'bg-[#0f766e] text-white border-[#0f766e]'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-[#0f766e]'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
                <div className="flex items-center gap-1.5 ml-auto">
                  <span className="text-slate-500 font-semibold">Custom ₹</span>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={customTipText}
                    onChange={(e) => {
                      setCustomTipText(e.target.value);
                      const val = Math.max(0, Math.min(5000, Math.floor(Number(e.target.value) || 0)));
                      setTipRupees(val);
                    }}
                    placeholder="0"
                    className="w-20 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Payment Method */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3">
              <h2 className="font-bold text-xs uppercase tracking-wider text-slate-600 flex items-center space-x-1.5">
                <CreditCard className="h-3.5 w-3.5 text-[#0f766e]" />
                <span>Payment Method</span>
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label
                  onClick={() => setPaymentMethod('DEMO_ONLINE')}
                  className={`border rounded-xl p-3 cursor-pointer transition-all flex items-center justify-between ${
                    paymentMethod === 'DEMO_ONLINE'
                      ? 'border-[#0f766e] bg-teal-50/50 ring-1 ring-[#0f766e]'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <CreditCard className="h-4 w-4 text-[#0f766e]" />
                    <div>
                      <strong className="block font-bold text-slate-900">Demo Online Payment</strong>
                      <span className="text-[10px] text-slate-500">Test checkout mode</span>
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'DEMO_ONLINE'}
                    onChange={() => setPaymentMethod('DEMO_ONLINE')}
                    className="text-[#0f766e]"
                  />
                </label>

                <label
                  onClick={() => setPaymentMethod('COD')}
                  className={`border rounded-xl p-3 cursor-pointer transition-all flex items-center justify-between ${
                    paymentMethod === 'COD'
                      ? 'border-[#0f766e] bg-teal-50/50 ring-1 ring-[#0f766e]'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <Banknote className="h-4 w-4 text-emerald-600" />
                    <div>
                      <strong className="block font-bold text-slate-900">Cash on Delivery</strong>
                      <span className="text-[10px] text-slate-500">Pay on OTP handoff</span>
                    </div>
                  </div>
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === 'COD'}
                    onChange={() => setPaymentMethod('COD')}
                    className="text-[#0f766e]"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Price Details */}
          <div className="lg:col-span-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm sticky top-[72px]">
              <div className="p-4 border-b border-slate-100">
                <h2 className="font-bold text-xs uppercase text-slate-500 tracking-wider">
                  Order Summary ({shopsInCart.length} store{shopsInCart.length > 1 ? 's' : ''})
                </h2>
              </div>

              <div className="p-4 space-y-3 text-xs">
                {feeRules.freeDeliveryAboveSubtotalEnabled &&
                  deliveryType === 'STANDARD' &&
                  liveQuote?.promotionApplied === 'NONE' &&
                  (liveQuote?.amountNeededToQualifyPaise || 0) > 0 && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] font-semibold text-amber-900">
                      Add ₹{(liveQuote.amountNeededToQualifyPaise / 100).toFixed(2)} more in products (subtotal &gt; ₹{feeRules.freeDeliveryThresholdRupees}) for Free Standard Delivery!
                    </div>
                  )}

                {liveQuote?.promotionLabel && (
                  <div
                    data-testid="promo-applied-banner"
                    className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-[11px] font-bold text-emerald-800"
                  >
                    ✓ {liveQuote.promotionLabel}
                  </div>
                )}

                {!user && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-700">
                    Sign in to verify first-order free delivery eligibility for your account.
                  </div>
                )}

                {liveQuote?.deliveryCategoryAvailable === false && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-[11px] font-semibold text-rose-800">
                    {liveQuote.deliveryCategoryReason || 'Selected delivery option is unavailable for this distance.'}
                  </div>
                )}

                {liveQuote?.requiresMultiJourneyConfirmation && liveQuote?.multiJourneyExplanation && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900">
                    {liveQuote.multiJourneyExplanation}
                  </div>
                )}

                <div className="flex justify-between text-slate-700">
                  <span>Products Subtotal ({items.length} line{items.length > 1 ? 's' : ''})</span>
                  <span>₹{quotedSubtotalRupees.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>
                    {liveQuote?.isDistanceEstimate ? 'Delivery Fee (Est. distance)' : 'Combined Delivery Fee'} (
                    {liveQuote?.journeyCount && liveQuote.journeyCount > 1
                      ? `${liveQuote.journeyCount} journeys`
                      : `${shopsInCart.length} shop${shopsInCart.length > 1 ? 's' : ''}, 1 journey`}
                    )
                  </span>
                  <span>
                    {quotedDiscountRupees > 0 ? (
                      <>
                        <span className="line-through text-slate-400 mr-1.5">
                          ₹{quotedOriginalDeliveryRupees.toFixed(2)}
                        </span>
                        <strong className="text-emerald-700">₹{quotedDeliveryFeeRupees.toFixed(2)}</strong>
                      </>
                    ) : (
                      `₹${quotedDeliveryFeeRupees.toFixed(2)}`
                    )}
                  </span>
                </div>
                {quotedAdditionalPickupRupees > 0 && (
                  <div className="flex justify-between text-slate-700">
                    <span>Additional Shop Pickup Fee</span>
                    <span>₹{quotedAdditionalPickupRupees.toFixed(2)}</span>
                  </div>
                )}
                {quotedDiscountRupees > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Promo Delivery Savings</span>
                    <span>-₹{quotedDiscountRupees.toFixed(2)}</span>
                  </div>
                )}
                {quotedPlatformFeeRupees > 0 && (
                  <div className="flex justify-between text-slate-700">
                    <span>Platform Service Fee</span>
                    <span>₹{quotedPlatformFeeRupees.toFixed(2)}</span>
                  </div>
                )}
                {quotedPackagingRupees > 0 && (
                  <div className="flex justify-between text-slate-700">
                    <span>Shop Packaging Fee</span>
                    <span>₹{quotedPackagingRupees.toFixed(2)}</span>
                  </div>
                )}
                {quotedSmallOrderRupees > 0 && (
                  <div className="flex justify-between text-slate-700">
                    <span>Small-Order Fee</span>
                    <span>₹{quotedSmallOrderRupees.toFixed(2)}</span>
                  </div>
                )}
                {quotedTipRupees > 0 && (
                  <div className="flex justify-between text-teal-700 font-semibold">
                    <span>Partner Tip ({shopsInCart.length > 1 ? 'Split evenly across stores' : 'Full tip'})</span>
                    <span>₹{quotedTipRupees.toFixed(2)}</span>
                  </div>
                )}

                <div className="pt-3 border-t border-dashed border-slate-200 flex justify-between font-black text-base text-slate-900">
                  <span>{hasCustomLocation && !quoteLoading ? 'Quoted Total' : 'Estimated Total'}</span>
                  <span>₹{estimatedTotal.toFixed(2)}</span>
                </div>

                <p className="text-[11px] text-[#0f766e] font-semibold">
                  {liveQuote?.distanceIsEstimate
                    ? 'Distance charges use straight-line estimates until road routing is configured. No GST/taxes claimed.'
                    : 'Server-quoted pricing verified at checkout (no hidden charges or fabricated taxes).'}
                </p>
              </div>

              <div className="hidden md:block p-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
                <button
                  type="button"
                  data-testid="place-order-btn"
                  onClick={handleCheckout}
                  disabled={placingOrder || minOrderViolations.length > 0}
                  className="w-full bg-[#e11d48] hover:bg-rose-700 text-white font-bold py-3.5 px-6 rounded-full shadow-md transition-all active:scale-95 flex items-center justify-center space-x-2 text-sm disabled:opacity-50"
                >
                  {placingOrder ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Placing Order...</span>
                    </>
                  ) : (
                    <span>PLACE ORDER</span>
                  )}
                </button>
              </div>

              <div className="p-3 border-t border-slate-100 flex items-center space-x-2 text-[11px] text-slate-500">
                <ShieldCheck className="h-4 w-4 text-[#059669] shrink-0" />
                <span>Server-authoritative stock reservation & multi-shop checkout.</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Bottom Bar */}
      <div className="md:hidden fixed bottom-[52px] left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-2.5 flex items-center justify-between shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
        <div>
          <span className="text-[10px] text-slate-500">Est. Total</span>
          <p className="text-base font-black text-slate-900 leading-none">₹{estimatedTotal}</p>
        </div>
        <button
          type="button"
          onClick={handleCheckout}
          disabled={placingOrder || minOrderViolations.length > 0}
          className="bg-[#e11d48] hover:bg-rose-700 text-white font-bold py-2.5 px-6 rounded-full text-xs shadow-md disabled:opacity-50"
        >
          {placingOrder ? 'Processing...' : 'PLACE ORDER'}
        </button>
      </div>

      {showLocationModal && (
        <LocationPicker
          initialLocation={currentLocation}
          title="Select Delivery Location"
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
