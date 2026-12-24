'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Order, OrderStatus } from '@/types/order';
import { GoogleMap, MapMarker } from '@/components/maps/GoogleMap';
import { PackageLabelModal } from '@/components/packages/PackageLabelModal';
import { PackageLabelData } from '@/types/package';
import { OrderContactButton } from '@/components/calling/OrderContactButton';
import {
  ClipboardList,
  Truck,
  Loader2,
  Store,
  Radio,
  MapPin,
  AlertTriangle,
  RefreshCw,
  Package as PackageIcon,
  QrCode,
  KeyRound,
  Search,
  CheckCircle,
} from 'lucide-react';

export default function BusinessOrdersPage() {
  const { user } = useAuth();
  const { selectedStoreId, selectedStore } = useBusinessStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [trackedPartners, setTrackedPartners] = useState<any[]>([]);
  const [filter, setFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [packagesByOrder, setPackagesByOrder] = useState<Record<string, any[]>>({});
  const [pkgLoadingOrder, setPkgLoadingOrder] = useState<string | null>(null);
  const [pickupPinInputs, setPickupPinInputs] = useState<Record<string, string>>({});
  const [pickupErrors, setPickupErrors] = useState<Record<string, string>>({});
  const [verifyingPkg, setVerifyingPkg] = useState<string | null>(null);
  const [activeLabel, setActiveLabel] = useState<PackageLabelData | null>(null);
  const [actionBanner, setActionBanner] = useState('');

  const [lookupInput, setLookupInput] = useState('');
  const [lookupError, setLookupError] = useState('');

  const loadPartnerTracking = useCallback(async () => {
    if (!selectedStoreId) {
      setTrackedPartners([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/business/partner-tracking?storeId=${encodeURIComponent(selectedStoreId)}`
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.partners)) {
        setTrackedPartners(data.partners);
      } else {
        setTrackedPartners([]);
      }
    } catch {
      // keep silent polling non-fatal
    }
  }, [selectedStoreId]);

  const loadOrders = useCallback(async () => {
    if (!selectedStoreId) {
      setOrders([]);
      setTrackedPartners([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(`/api/business/dashboard?storeId=${encodeURIComponent(selectedStoreId)}`);
      const data = await res.json();
      if (data.orders) setOrders(data.orders);
      await loadPartnerTracking();
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId, loadPartnerTracking]);

  useEffect(() => {
    if (user) void loadOrders();
  }, [user, loadOrders]);

  useEffect(() => {
    if (!user || !selectedStoreId) return;
    const timer = setInterval(() => {
      void loadPartnerTracking();
    }, 12000);
    return () => clearInterval(timer);
  }, [user, selectedStoreId, loadPartnerTracking]);

  const loadOrderPackages = async (orderId: string) => {
    if (!selectedStoreId) return;
    setPkgLoadingOrder(orderId);
    try {
      const res = await fetch(
        `/api/business/orders/${orderId}/packages?storeId=${encodeURIComponent(selectedStoreId)}`
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.packages)) {
        setPackagesByOrder((prev) => ({ ...prev, [orderId]: data.packages }));
      }
    } finally {
      setPkgLoadingOrder(null);
    }
  };

  const togglePackagesDrawer = async (orderId: string) => {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      return;
    }
    setExpandedOrderId(orderId);
    await loadOrderPackages(orderId);
  };

  const handleStatus = async (orderId: string, nextStatus: OrderStatus) => {
    setUpdatingId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, storeId: selectedStoreId }),
      });
      if (res.ok) await loadOrders();
    } finally {
      setUpdatingId(null);
    }
  };

  const handlePackagePrep = async (
    orderId: string,
    payload: { action: 'SPLIT_PACKAGES'; count: number } | { action: 'MARK_PACKED' } | { action: 'MARK_READY' }
  ) => {
    if (!selectedStoreId) return;
    setPkgLoadingOrder(orderId);
    setActionBanner('');
    try {
      const res = await fetch(
        `/api/business/orders/${orderId}/packages?storeId=${encodeURIComponent(selectedStoreId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, storeId: selectedStoreId }),
        }
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.packages)) {
        setPackagesByOrder((prev) => ({ ...prev, [orderId]: data.packages }));
        await loadOrders();
      }
    } finally {
      setPkgLoadingOrder(null);
    }
  };

  const handleVerifyPickupPin = async (orderId: string, packageId: string) => {
    const pin = (pickupPinInputs[packageId] || '').trim();
    if (!/^\d{6}$/.test(pin)) {
      setPickupErrors((prev) => ({ ...prev, [packageId]: 'Enter the 6-digit Pickup PIN from partner' }));
      return;
    }
    setVerifyingPkg(packageId);
    setPickupErrors((prev) => ({ ...prev, [packageId]: '' }));
    setActionBanner('');
    try {
      const res = await fetch(
        `/api/business/packages/${encodeURIComponent(packageId)}/verify-pickup?storeId=${encodeURIComponent(selectedStoreId || '')}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pickupPin: pin, storeId: selectedStoreId }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setPickupErrors((prev) => ({ ...prev, [packageId]: data.error || 'Pickup PIN verification failed' }));
      } else {
        setActionBanner(`Pickup verified for ${packageId}. Custody transferred to partner.`);
        setPickupPinInputs((prev) => ({ ...prev, [packageId]: '' }));
        await loadOrderPackages(orderId);
        await loadOrders();
      }
    } catch {
      setPickupErrors((prev) => ({ ...prev, [packageId]: 'Pickup verification request failed' }));
    } finally {
      setVerifyingPkg(null);
    }
  };

  const handleManualLookup = async () => {
    const val = lookupInput.trim();
    if (!val) return;
    setLookupError('');
    try {
      const res = await fetch(
        `/api/packages/lookup?packageId=${encodeURIComponent(val)}&storeId=${encodeURIComponent(selectedStoreId || '')}`
      );
      const data = await res.json();
      if (!res.ok || !data.order?._id) {
        setLookupError(data.error || 'Package not found for selected store');
        return;
      }
      setExpandedOrderId(data.order._id);
      await loadOrderPackages(data.order._id);
    } catch {
      setLookupError('Lookup failed');
    }
  };

  if (!selectedStore) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <Store className="mx-auto h-10 w-10 text-[#0f766e]" />
        <p className="text-sm font-bold text-slate-900">Register a Store First</p>
        <Link
          href="/business/stores/new"
          className="inline-block rounded-full bg-[#0f766e] px-5 py-2 text-xs font-bold text-white"
        >
          Add New Store
        </Link>
      </div>
    );
  }

  const filtered =
    filter === 'ALL' ? orders : orders.filter((o) => o.orderStatus === filter);

  return (
    <div className="p-4 sm:p-8 space-y-6">
      {activeLabel && <PackageLabelModal label={activeLabel} onClose={() => setActiveLabel(null)} />}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-6 w-6 text-[#0f766e]" />
            <span>Orders — {selectedStore.businessName}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Pack orders, print opaque QR labels, and verify the partner&apos;s 6-digit Pickup PIN upon handover.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Scan / enter Package ID (PK-...)"
              data-testid="package-lookup-input"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 w-48"
            />
            <button
              type="button"
              onClick={() => void handleManualLookup()}
              data-testid="package-lookup-btn"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Find</span>
            </button>
          </div>

          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Orders ({orders.length})</option>
            <option value="PENDING">Pending</option>
            <option value="SHOP_CONFIRMED">Confirmed</option>
            <option value="PREPARING">Preparing</option>
            <option value="READY_FOR_PICKUP">Ready for Pickup</option>
            <option value="TRAVELLER_ASSIGNED">Partner Assigned</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </div>
      </div>

      {lookupError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {lookupError}
        </div>
      )}
      {actionBanner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle className="h-4 w-4 text-emerald-600" />
          <span>{actionBanner}</span>
        </div>
      )}

      {trackedPartners.length > 0 && (
        <div
          data-testid="shop-partner-tracking-panel"
          className="rounded-2xl border border-teal-200 bg-white p-4 sm:p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[#0f766e]" />
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Assigned Delivery Partners Heading for Pickup
                </h2>
                <p className="text-[11px] text-slate-500">
                  Live GPS shown only while partner consents before Pickup PIN handover completes.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadPartnerTracking()}
              className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Refresh GPS</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {trackedPartners.map((tp) => (
              <div
                key={tp.partnerId}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-900">{tp.partnerName}</span>
                    <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-bold text-[#0f766e]">
                      ✓ Verified Partner
                    </span>
                  </div>
                  {tp.statusAlert === 'ARRIVED' ? (
                    <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                      Partner Arrived at Shop
                    </span>
                  ) : tp.statusAlert === 'APPROACHING' ? (
                    <span className="rounded-full bg-[#ea580c] px-2.5 py-0.5 text-[10px] font-bold text-white">
                      Approaching Shop
                    </span>
                  ) : null}
                </div>
                <p className="text-[11px] text-slate-600">
                  Assigned Orders ({tp.ordersCount}): {(tp.orderNumbers || []).join(', ')} · {tp.pickupProgress}
                </p>
                {tp.locationAvailable ? (
                  <>
                    <p className="text-[11px] font-semibold text-[#0f766e] flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      <span>
                        {typeof tp.distanceKm === 'number'
                          ? `~${tp.distanceKm.toFixed(2)} km away ${tp.distanceIsEstimate ? '(straight-line est.)' : '(road route)'}`
                          : 'Live coordinates active'}
                        {typeof tp.etaMinutes === 'number' ? ` · ETA ~${tp.etaMinutes} min` : ''}
                      </span>
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Last GPS update: {tp.lastUpdatedAt ? new Date(tp.lastUpdatedAt).toLocaleTimeString() : 'Just now'}
                      {tp.isStale && (
                        <span className="ml-2 font-bold text-amber-700">
                          ⚠ Location update is stale ({tp.ageSeconds}s ago)
                        </span>
                      )}
                    </p>
                  </>
                ) : (
                  <p className="text-[11px] font-semibold text-amber-700 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Live GPS currently unavailable or paused by partner</span>
                  </p>
                )}
              </div>
            ))}
          </div>

          {selectedStore.location?.latitude &&
            trackedPartners.some((tp) => tp.locationAvailable && typeof tp.latitude === 'number') && (
              <div className="h-60 rounded-xl overflow-hidden border border-slate-200">
                <GoogleMap
                  center={{
                    lat: selectedStore.location.latitude,
                    lng: selectedStore.location.longitude,
                  }}
                  zoom={13}
                  markers={[
                    {
                      id: `shop-${selectedStore._id}`,
                      latitude: selectedStore.location.latitude,
                      longitude: selectedStore.location.longitude,
                      title: selectedStore.businessName,
                      label: '🏪 Your Store',
                      color: 'teal',
                    },
                    ...trackedPartners
                      .filter((tp) => tp.locationAvailable && typeof tp.latitude === 'number')
                      .map((tp): MapMarker => ({
                        id: `partner-${tp.partnerId}`,
                        latitude: tp.latitude,
                        longitude: tp.longitude,
                        title: `${tp.partnerName} (${tp.ordersCount} orders)`,
                        label: `🚚 ${tp.partnerName}`,
                        color: 'route',
                      })),
                  ]}
                  height="100%"
                />
              </div>
            )}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ord) => {
            const isExpanded = expandedOrderId === ord._id;
            const orderPkgs = packagesByOrder[ord._id] || [];
            return (
              <div
                key={ord._id}
                data-testid={`business-order-card-${ord._id}`}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">
                        {ord.shopOrderCode || `#${ord.orderNumber}`}
                      </span>
                      {ord.checkoutCode && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-[#0f766e]">
                          Ref: {ord.checkoutCode}
                        </span>
                      )}
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        {ord.orderStatus.replace(/_/g, ' ')}
                      </span>
                      <span className="text-xs font-semibold text-[#0f766e]">₹{ord.subtotal}</span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {ord.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Destination Locality: {ord.deliveryLocation?.city || 'Customer Locality'} ·{' '}
                      {ord.deliveryType}
                    </p>
                    {ord.travellerName && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <p className="text-[11px] text-[#0f766e] font-semibold flex items-center gap-1">
                          <Truck className="h-3.5 w-3.5" /> Partner: {ord.travellerName}
                        </p>
                        {ord.orderStatus === 'TRAVELLER_ASSIGNED' && (
                          <OrderContactButton orderId={ord._id} target="partner" labelEn="Call Partner" />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void togglePackagesDrawer(ord._id)}
                      data-testid={`manage-packages-btn-${ord._id}`}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                    >
                      <PackageIcon className="h-3.5 w-3.5 text-[#0f766e]" />
                      <span>{isExpanded ? 'Hide Packages & PIN' : 'Packages, QR & Pickup PIN'}</span>
                    </button>

                    {ord.orderStatus === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          disabled={updatingId === ord._id}
                          onClick={() => void handleStatus(ord._id, 'SHOP_CONFIRMED')}
                          className="rounded-full bg-[#0f766e] px-4 py-1.5 text-xs font-bold text-white"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === ord._id}
                          onClick={() => void handleStatus(ord._id, 'CANCELLED')}
                          className="rounded-full border border-rose-300 bg-rose-50 px-4 py-1.5 text-xs font-semibold text-rose-700"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {ord.orderStatus === 'SHOP_CONFIRMED' && (
                      <button
                        type="button"
                        disabled={updatingId === ord._id}
                        onClick={() => void handleStatus(ord._id, 'PREPARING')}
                        className="rounded-full bg-blue-600 px-4 py-1.5 text-xs font-bold text-white"
                      >
                        Mark Preparing
                      </button>
                    )}
                    {['SHOP_CONFIRMED', 'PREPARING'].includes(ord.orderStatus) && (
                      <button
                        type="button"
                        disabled={updatingId === ord._id}
                        onClick={() => void handleStatus(ord._id, 'READY_FOR_PICKUP')}
                        className="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white"
                      >
                        Ready for Pickup
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div
                    data-testid={`business-packages-drawer-${ord._id}`}
                    className="border-t border-slate-200 pt-3 space-y-3"
                  >
                    {pkgLoadingOrder === ord._id ? (
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading package records...
                      </div>
                    ) : (
                      <>
                        {['PENDING', 'SHOP_CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'].includes(
                          ord.orderStatus
                        ) && (
                          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                            <span className="font-bold text-slate-700">Preparation:</span>
                            <button
                              type="button"
                              onClick={() => void handlePackagePrep(ord._id, { action: 'MARK_PACKED' })}
                              className="rounded-full bg-slate-800 px-3 py-1 text-[11px] font-bold text-white"
                            >
                              Mark Packed
                            </button>
                            <button
                              type="button"
                              onClick={() => void handlePackagePrep(ord._id, { action: 'MARK_READY' })}
                              className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white"
                            >
                              Mark Packages Ready
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handlePackagePrep(ord._id, {
                                  action: 'SPLIT_PACKAGES',
                                  count: Math.min(5, orderPkgs.length + 1),
                                })
                              }
                              className="rounded-full border border-slate-300 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700"
                            >
                              + Split Extra Box
                            </button>
                          </div>
                        )}

                        <div className="space-y-2.5">
                          {orderPkgs.map((pkg) => (
                            <div
                              key={pkg.packageId}
                              data-testid={`shop-pkg-row-${pkg.packageId}`}
                              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-xs font-black text-slate-900">{pkg.packageId}</span>
                                  <span className="ml-2 text-[11px] text-slate-500">
                                    Pkg {pkg.sequenceNumber} of {pkg.totalOrderPackages} · {pkg.weightKg} kg
                                  </span>
                                  <span className="ml-2 rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0f766e]">
                                    {pkg.custodyState}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => pkg.label && setActiveLabel(pkg.label)}
                                  data-testid={`print-label-${pkg.packageId}`}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#0f766e] bg-white px-3 py-1 text-[11px] font-bold text-[#0f766e] hover:bg-teal-50"
                                >
                                  <QrCode className="h-3.5 w-3.5" />
                                  <span>Print QR Label</span>
                                </button>
                              </div>

                              {pkg.custodyState === 'ASSIGNED' && (
                                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-2">
                                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-950">
                                    <KeyRound className="h-3.5 w-3.5 text-amber-700" />
                                    <span>
                                      Enter Partner&apos;s 6-Digit Pickup PIN to Confirm Handover
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      maxLength={6}
                                      value={pickupPinInputs[pkg.packageId] || ''}
                                      onChange={(e) =>
                                        setPickupPinInputs((prev) => ({
                                          ...prev,
                                          [pkg.packageId]: e.target.value.replace(/\D/g, ''),
                                        }))
                                      }
                                      data-testid={`pickup-pin-input-${pkg.packageId}`}
                                      placeholder="••••••"
                                      className="w-32 rounded-lg border border-slate-300 bg-white p-1.5 text-center text-sm font-black tracking-widest text-slate-900"
                                    />
                                    <button
                                      type="button"
                                      disabled={verifyingPkg === pkg.packageId}
                                      onClick={() => void handleVerifyPickupPin(ord._id, pkg.packageId)}
                                      data-testid={`verify-pickup-btn-${pkg.packageId}`}
                                      className="rounded-full bg-[#0f766e] px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                                    >
                                      {verifyingPkg === pkg.packageId
                                        ? 'Verifying...'
                                        : 'Verify Pickup PIN'}
                                    </button>
                                  </div>
                                  {pickupErrors[pkg.packageId] && (
                                    <p className="text-[11px] font-semibold text-rose-600">
                                      {pickupErrors[pkg.packageId]}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-400">
              No matching orders in {selectedStore.businessName}.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
