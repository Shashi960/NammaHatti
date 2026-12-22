'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { RouteMap } from '@/components/maps/RouteMap';
import { Badge } from '@/components/ui/Badge';
import {
  CheckCircle,
  KeyRound,
  Loader2,
  Navigation,
  ExternalLink,
  Radio,
  MapPin,
  AlertTriangle,
} from 'lucide-react';

export default function RoutePoolDetailPage() {
  const params = useParams<{ id: string }>();
  const poolId = params?.id;
  const { user } = useAuth();
  const [pool, setPool] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [packages, setPackages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);

  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [otpErrors, setOtpErrors] = useState<Record<string, string>>({});
  const [verifyingOrder, setVerifyingOrder] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Consent-based live pickup GPS sharing
  const [sharingActive, setSharingActive] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('');
  const [gpsError, setGpsError] = useState('');
  const [lastSharedAt, setLastSharedAt] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const loadPool = useCallback(async () => {
    if (!poolId) return;
    try {
      setLoading(true);
      const res = await fetch('/api/traveller/route-pools');
      const data = await res.json();
      const current = data.routePools?.find((p: any) => p._id === poolId);
      if (current) {
        setPool(current);
        setOrders(current.orders || []);
        setPackages(current.packages || []);
      } else if (data.error) {
        setError(data.error);
      }
    } catch {
      setError('Failed to load route pool details');
    } finally {
      setLoading(false);
    }
  }, [poolId]);

  useEffect(() => {
    if (user) void loadPool();
  }, [user, loadPool]);

  const stopLiveSharing = useCallback(async () => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setSharingActive(false);
    setGpsStatus('Location sharing stopped');
    try {
      await fetch('/api/partner/location', { method: 'DELETE' });
    } catch {
      // ignore network error on stop
    }
  }, []);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const pushLivePosition = useCallback(
    async (lat: number, lng: number, accuracy?: number) => {
      if (!poolId) return;
      try {
        const res = await fetch('/api/partner/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            poolId,
            latitude: lat,
            longitude: lng,
            accuracyMeters: accuracy ?? null,
            isSharingActive: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setGpsError(data.error || 'Could not update live location');
          return;
        }
        if (!data.isSharingActive) {
          setSharingActive(false);
          setGpsStatus(data.message || 'All pickups completed; location sharing stopped');
          if (watchIdRef.current !== null && navigator.geolocation) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
          }
          return;
        }
        setGpsError('');
        setLastSharedAt(new Date().toLocaleTimeString());
        if (accuracy && accuracy > 150) {
          setGpsStatus(`Sharing active (low GPS precision: ~${Math.round(accuracy)} m)`);
        } else {
          setGpsStatus(
            `Sharing live pickup GPS with ${data.activeShopIds?.length || 0} pending shop(s)`
          );
        }
      } catch {
        setGpsError('Network interruption while updating live pickup location');
      }
    },
    [poolId]
  );

  const handleStartLiveSharing = () => {
    setGpsError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Device GPS / browser geolocation is not supported on this device.');
      return;
    }
    setSharingActive(true);
    setGpsStatus('Requesting device GPS permission...');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void pushLivePosition(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      },
      (err) => {
        setSharingActive(false);
        setGpsError(
          err.code === 1
            ? 'Location permission denied. Enable browser location permission to share pickup progress.'
            : 'Unable to acquire device GPS fix.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void pushLivePosition(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'GPS permission revoked.'
            : 'Intermittent GPS signal while en route.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
  };

  const handleAcceptPool = async () => {
    setAccepting(true);
    setError('');
    try {
      const res = await fetch(`/api/partner/route-pools/${poolId}/accept`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to accept route pool');
        setAccepting(false);
        return;
      }
      await loadPool();
    } catch {
      setError('An error occurred accepting route pool');
    } finally {
      setAccepting(false);
    }
  };

  const handleVerifyPackageDelivery = async (packageId: string) => {
    const code = (otpInputs[packageId] || '').trim();
    if (!/^\d{6}$/.test(code)) {
      setOtpErrors((prev) => ({ ...prev, [packageId]: 'Enter the 6-digit Delivery PIN from customer' }));
      return;
    }
    setVerifyingOrder(packageId);
    setOtpErrors((prev) => ({ ...prev, [packageId]: '' }));
    try {
      const res = await fetch(`/api/partner/packages/${encodeURIComponent(packageId)}/verify-delivery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliveryPin: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOtpErrors((prev) => ({ ...prev, [packageId]: data.error || 'Incorrect Delivery PIN' }));
      } else {
        setOtpInputs((prev) => ({ ...prev, [packageId]: '' }));
        await loadPool();
      }
    } catch {
      setOtpErrors((prev) => ({ ...prev, [packageId]: 'Verification request failed' }));
    } finally {
      setVerifyingOrder(null);
    }
  };

  const handleMarkOutForDelivery = async (orderId: string) => {
    setVerifyingOrder(orderId);
    setOtpErrors((prev) => ({ ...prev, [orderId]: '' }));
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'OUT_FOR_DELIVERY',
          note: 'Partner started final delivery drop-off',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOtpErrors((prev) => ({ ...prev, [orderId]: data.error || 'Failed to update status' }));
      } else {
        await loadPool();
      }
    } catch {
      setOtpErrors((prev) => ({ ...prev, [orderId]: 'Status update failed' }));
    } finally {
      setVerifyingOrder(null);
    }
  };

  const handleVerifyOtp = async (orderId: string) => {
    const code = otpInputs[orderId];
    if (!code || code.length !== 6) {
      setOtpErrors((prev) => ({ ...prev, [orderId]: 'Please enter a 6-digit code' }));
      return;
    }
    setVerifyingOrder(orderId);
    setOtpErrors((prev) => ({ ...prev, [orderId]: '' }));
    try {
      const res = await fetch(`/api/orders/${orderId}/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOtpErrors((prev) => ({ ...prev, [orderId]: data.error || 'Incorrect delivery code' }));
      } else {
        await loadPool();
      }
    } catch {
      setOtpErrors((prev) => ({ ...prev, [orderId]: 'Verification request failed' }));
    } finally {
      setVerifyingOrder(null);
    }
  };

  if (loading || !pool) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-slate-500">
        {loading ? <Loader2 className="h-6 w-6 animate-spin text-[#0f766e]" /> : error || 'Route pool not found'}
      </div>
    );
  }

  const isAccepted = pool.status !== 'OPEN';
  const unpickedStopsCount = (pool.pickupStops || []).filter((s: any) => !s.isPickedUp).length;
  const completedDeliveries = orders.filter((o) => ['DELIVERED', 'COMPLETED'].includes(o.orderStatus)).length;

  return (
    <div className="mx-auto max-w-5xl px-3 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header Summary Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-[#0f766e]">
              {pool.poolCode}
            </span>
            <Badge type={pool.status.toLowerCase() as any} customLabel={`Pool: ${pool.status}`} />
            {pool.routeIsEstimate && (
              <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                Straight-Line Est.
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs">
            {pool.googleMapsRouteUrl && (
              <a
                href={pool.googleMapsRouteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3.5 py-1.5 font-bold text-white hover:bg-slate-800"
              >
                <Navigation className="h-3 w-3" />
                <span>Open Full Route in Maps</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <Link href="/partner/home" className="font-semibold text-slate-500 hover:text-slate-900">
              Partner Hub
            </Link>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              {pool.origin?.city} → {pool.destinationLabel || pool.destination?.city}
            </h1>
            <p className="text-xs text-slate-500">
              Completed Pickups: {(pool.pickupStops?.length || 0) - unpickedStopsCount}/{pool.pickupStops?.length || 0} · Completed Drops: {completedDeliveries}/{orders.length}
            </p>
          </div>

          <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs">
            <div>
              <span className="text-[10px] text-slate-400 font-semibold uppercase block">Packages</span>
              <span className="text-base font-bold text-slate-900">{pool.packageCount}</span>
            </div>
            <div className="border-l border-slate-200 pl-3">
              <span className="text-[10px] text-slate-400 font-semibold uppercase block">Weight</span>
              <span className="text-base font-bold text-slate-900">{pool.totalWeightKg} kg</span>
            </div>
            <div className="border-l border-slate-200 pl-3">
              <span className="text-[10px] text-[#0f766e] font-semibold uppercase block">Payout Est.</span>
              <span className="text-base font-black text-[#0f766e]">₹{pool.estimatedEarnings}</span>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">{error}</div>
        )}

        {pool.status === 'OPEN' && (
          <button
            type="button"
            onClick={() => void handleAcceptPool()}
            disabled={accepting}
            className="w-full flex items-center justify-center gap-2 rounded-full bg-[#ea580c] py-3.5 text-sm font-bold text-white shadow-md hover:bg-orange-700 disabled:opacity-50"
          >
            {accepting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{accepting ? 'Locking Route Pool...' : 'ACCEPT ROUTE POOL'}</span>
          </button>
        )}

        {/* Consent-Based Live Location Sharing Control for Assigned Unpicked Shops */}
        {isAccepted && unpickedStopsCount > 0 && (
          <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-teal-950">
                <Radio className={`h-4 w-4 ${sharingActive ? 'text-emerald-600 animate-pulse' : 'text-slate-500'}`} />
                <span>Live Pickup Location Sharing (Consent-Based)</span>
              </div>
              <p className="text-[11px] text-teal-900">
                {gpsStatus || 'Share your real-time GPS with your assigned pending pickup shop(s) while collecting packages. Automatically stops after pickup completion.'}
                {lastSharedAt ? ` · Last updated ${lastSharedAt}` : ''}
              </p>
              {gpsError && (
                <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1 pt-0.5">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>{gpsError}</span>
                </p>
              )}
            </div>

            {!sharingActive ? (
              <button
                type="button"
                data-testid="start-location-sharing-btn"
                onClick={handleStartLiveSharing}
                className="rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 shrink-0"
              >
                Start Sharing Pickup GPS
              </button>
            ) : (
              <button
                type="button"
                data-testid="stop-location-sharing-btn"
                onClick={() => void stopLiveSharing()}
                className="rounded-full bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 shrink-0"
              >
                Stop Sharing GPS
              </button>
            )}
          </div>
        )}
      </div>

      {/* Route Map Overview */}
      <div className="space-y-2">
        <h2 className="font-bold text-sm text-slate-900">Route Overview: Shops & Destination</h2>
        <RouteMap
          origin={pool.origin}
          destination={pool.destination}
          pickupStops={pool.pickupStops || []}
          height="280px"
        />
      </div>

      {/* 1. Shop-Wise Pickup Stops Sequence */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h2 className="font-bold text-sm text-slate-900">
            1. Ordered Pickup Stops ({(pool.pickupStops?.length || 0) - unpickedStopsCount}/{pool.pickupStops?.length || 0} completed)
          </h2>
        </div>

        <div className="space-y-3">
          {(pool.pickupStops || []).map((stop: any, idx: number) => (
            <div
              key={stop.shopId}
              className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                stop.isPickedUp ? 'bg-emerald-50/40 border-emerald-200' : 'bg-white border-slate-200'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white font-bold text-[10px]">
                    {idx + 1}
                  </span>
                  <span className="font-bold text-xs sm:text-sm text-slate-900">{stop.shopName}</span>
                  {stop.isPickedUp && (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                      ✓ Picked Up
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 pl-7">{stop.shopAddress}</p>
                <p className="text-[11px] text-slate-600 pl-7 font-medium">
                  {stop.packageCount} package(s) · {stop.orderIds?.length || 0} order(s)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pl-7 sm:pl-0">
                {stop.googleMapsNavigationUrl && (
                  <a
                    href={stop.googleMapsNavigationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`navigate-shop-${stop.shopId}`}
                    className="inline-flex items-center gap-1 rounded-full border border-[#0f766e] px-3.5 py-1.5 text-xs font-bold text-[#0f766e] hover:bg-teal-50"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>Navigate to Shop</span>
                  </a>
                )}
                {isAccepted && !stop.isPickedUp && (
                  <div className="flex flex-col gap-1.5">
                    {packages
                      .filter((pk) => pk.shopId === stop.shopId && pk.custodyState === 'ASSIGNED')
                      .map((pk) => (
                        <div
                          key={pk.packageId}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs"
                        >
                          <span className="font-bold text-slate-800">{pk.packageId}:</span>{' '}
                          <span className="text-amber-900">Pickup PIN </span>
                          <span
                            data-testid={`partner-pickup-pin-${pk.packageId}`}
                            className="font-black tracking-widest text-amber-950"
                          >
                            {pk.pickupPin || 'Issued'}
                          </span>
                          <span className="block text-[10px] text-amber-800">
                            Present this PIN to {stop.shopName} for handover verification
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Customer-Wise Delivery Stops & OTP Completion */}
      {isAccepted && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="font-bold text-sm text-slate-900">
              2. Assigned Delivery Stops ({completedDeliveries}/{orders.length} delivered)
            </h2>
            <span className="text-xs text-slate-500">Exact customer addresses unlocked</span>
          </div>

          <div className="space-y-4">
            {orders.map((ord) => {
              const isDelivered = ord.orderStatus === 'COMPLETED' || ord.orderStatus === 'DELIVERED';
              return (
                <div
                  key={ord._id}
                  data-testid={`assigned-delivery-${ord._id}`}
                  className={`rounded-xl border p-4 space-y-3 ${
                    isDelivered ? 'bg-green-50/50 border-green-200' : 'bg-slate-50/60 border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">Order #{ord.orderNumber}</span>
                        <Badge
                          type={ord.orderStatus.toLowerCase().replace(/_/g, '-') as any}
                          customLabel={ord.orderStatus.replace(/_/g, ' ')}
                        />
                      </div>
                      <p className="text-xs text-slate-700 font-semibold">
                        Customer: {ord.customerName}
                      </p>
                      <p className="text-xs text-slate-700 flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#ea580c] shrink-0" />
                        <span>Deliver to: {ord.deliveryLocation?.formattedAddress}</span>
                      </p>
                      {ord.deliveryLocation?.landmark && (
                        <p className="text-[11px] text-slate-500">
                          Landmark: {ord.deliveryLocation.landmark}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {ord.navigationUrl && !isDelivered && (
                        <a
                          href={ord.navigationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid={`navigate-customer-${ord._id}`}
                          className="inline-flex items-center gap-1 rounded-full bg-[#ea580c] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          <span>Navigate to Customer</span>
                        </a>
                      )}
                      <div className="text-right">
                        <span className="text-sm font-bold text-[#0f766e]">₹{ord.travellerEarnings}</span>
                        <span className="block text-[10px] text-slate-400">earnings</span>
                      </div>
                    </div>
                  </div>

                  {!isDelivered ? (
                    <div className="rounded-lg bg-white p-3 border border-slate-200 space-y-2.5">
                      {ord.orderStatus === 'PICKED_UP' && (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2 text-xs">
                          <span className="text-teal-900 font-medium">
                            Package collected! Notify customer when heading to drop-off:
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleMarkOutForDelivery(ord._id)}
                            disabled={verifyingOrder === ord._id}
                            className="rounded-full bg-[#0f766e] px-3 py-1 text-[11px] font-bold text-white hover:bg-teal-800 shrink-0"
                          >
                            Mark Out for Delivery
                          </button>
                        </div>
                      )}

                      {(() => {
                        const orderPkgs = packages.filter((pk) => pk.orderId === ord._id);
                        if (orderPkgs.length > 0) {
                          return (
                            <div className="space-y-2">
                              <p className="text-[11px] font-bold text-slate-600">
                                Packages ({orderPkgs.filter((p) => p.custodyState === 'DELIVERED').length}/
                                {orderPkgs.length} delivered)
                              </p>
                              {orderPkgs.map((pk) => (
                                <div
                                  key={pk.packageId}
                                  data-testid={`partner-pkg-delivery-${pk.packageId}`}
                                  className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2"
                                >
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-bold text-slate-900">
                                      {pk.packageId} (Pkg {pk.sequenceNumber}/{pk.totalOrderPackages})
                                    </span>
                                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                      {pk.custodyState}
                                    </span>
                                  </div>
                                  {pk.custodyState === 'DELIVERED' ? (
                                    <p className="text-[11px] font-bold text-emerald-700">
                                      ✓ Package Delivered (PIN Verified)
                                    </p>
                                  ) : ['PICKED_UP', 'OUT_FOR_DELIVERY', 'FAILED_DELIVERY'].includes(
                                      pk.custodyState
                                    ) ? (
                                    <>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <input
                                          type="text"
                                          maxLength={6}
                                          value={otpInputs[pk.packageId] || ''}
                                          onChange={(e) =>
                                            setOtpInputs((prev) => ({
                                              ...prev,
                                              [pk.packageId]: e.target.value.replace(/\D/g, ''),
                                            }))
                                          }
                                          data-testid={`delivery-pin-input-${pk.packageId}`}
                                          placeholder="Delivery PIN"
                                          className="w-32 rounded-lg border border-slate-300 bg-white p-1.5 text-center text-sm font-black tracking-widest text-slate-900"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => void handleVerifyPackageDelivery(pk.packageId)}
                                          disabled={verifyingOrder === pk.packageId}
                                          data-testid={`verify-delivery-btn-${pk.packageId}`}
                                          className="rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
                                        >
                                          {verifyingOrder === pk.packageId
                                            ? 'Verifying...'
                                            : 'Verify Package Delivery'}
                                        </button>
                                      </div>
                                      {otpErrors[pk.packageId] && (
                                        <p className="text-[11px] font-semibold text-rose-600">
                                          {otpErrors[pk.packageId]}
                                        </p>
                                      )}
                                    </>
                                  ) : (
                                    <p className="text-[11px] text-amber-800">
                                      Awaiting shop Pickup PIN verification before delivery.
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        }

                        return (
                          <>
                            <div className="flex items-center gap-1.5 text-xs text-slate-700 font-semibold">
                              <KeyRound className="h-4 w-4 text-[#0f766e]" />
                              <span>Enter Customer&apos;s 6-Digit Delivery PIN:</span>
                            </div>

                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                maxLength={6}
                                value={otpInputs[ord._id] || ''}
                                onChange={(e) =>
                                  setOtpInputs((prev) => ({
                                    ...prev,
                                    [ord._id]: e.target.value.replace(/\D/g, ''),
                                  }))
                                }
                                placeholder="••••••"
                                className="w-36 rounded-lg border border-slate-300 p-2 text-center text-sm font-black tracking-widest text-slate-900"
                              />
                              <button
                                type="button"
                                onClick={() => void handleVerifyOtp(ord._id)}
                                disabled={verifyingOrder === ord._id}
                                className="rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
                              >
                                {verifyingOrder === ord._id ? 'Verifying...' : 'Verify & Complete Delivery'}
                              </button>
                            </div>

                            {otpErrors[ord._id] && (
                              <p className="text-[11px] font-semibold text-rose-600">{otpErrors[ord._id]}</p>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-100/70 p-2.5 rounded-lg">
                      <CheckCircle className="h-4 w-4 text-emerald-600" />
                      <span>✓ Delivery Confirmed (Payout: ₹{ord.travellerEarnings})</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
