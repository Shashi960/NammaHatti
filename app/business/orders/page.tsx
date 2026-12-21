'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Order, OrderStatus } from '@/types/order';
import { GoogleMap, MapMarker } from '@/components/maps/GoogleMap';
import {
  ClipboardList,
  Truck,
  Loader2,
  Store,
  Radio,
  MapPin,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

export default function BusinessOrdersPage() {
  const { user } = useAuth();
  const { selectedStoreId, selectedStore } = useBusinessStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [trackedPartners, setTrackedPartners] = useState<any[]>([]);
  const [filter, setFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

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

  const handleStatus = async (orderId: string, nextStatus: OrderStatus) => {
    setUpdatingId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) await loadOrders();
    } finally {
      setUpdatingId(null);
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-6 w-6 text-[#0f766e]" />
            <span>Orders — {selectedStore.businessName}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Confirm, prepare, and mark store packages ready for pickup. Customer private details remain masked.
          </p>
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="ALL">All Orders ({orders.length})</option>
          <option value="PENDING">Pending</option>
          <option value="SHOP_CONFIRMED">Confirmed</option>
          <option value="PREPARING">Preparing</option>
          <option value="READY_FOR_PICKUP">Ready for Pickup</option>
          <option value="COMPLETED">Completed</option>
        </select>
      </div>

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
                  Live GPS shown only while partner consents during active unassigned pickup stops.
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
          {filtered.map((ord) => (
            <div
              key={ord._id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-slate-900">#{ord.orderNumber}</span>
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
                  <p className="text-[11px] text-[#0f766e] font-semibold flex items-center gap-1">
                    <Truck className="h-3.5 w-3.5" /> Partner: {ord.travellerName}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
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
          ))}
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
