'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { PartnerPendingGate } from '@/components/partner/PartnerPendingGate';
import { buildGoogleMapsNavigationUrl } from '@/lib/navigation';
import {
  MapPin,
  Clock,
  Package,
  Navigation,
  IndianRupee,
  Loader2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Radio,
  ArrowRight,
  Store,
} from 'lucide-react';

type TabKey = 'available' | 'pickups' | 'deliveries';

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function PartnerHomePage() {
  const { user } = useAuth();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [operationalAuthorized, setOperationalAuthorized] = useState(false);
  const [kyc, setKyc] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [checklist, setChecklist] = useState<any>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('available');
  const [isAvailableOnline, setIsAvailableOnline] = useState(true);
  const [availableOrders, setAvailableOrders] = useState<any[]>([]);
  const [destinations, setDestinations] = useState<Array<{ name: string; count: number }>>([]);
  const [shops, setShops] = useState<Array<{ shopId: string; shopName: string; count: number }>>([]);
  const [selectedDest, setSelectedDest] = useState<string>('');
  const [selectedShop, setSelectedShop] = useState<string>('');
  const [myPickups, setMyPickups] = useState<any[]>([]);
  const [activeDeliveries, setActiveDeliveries] = useState<any[]>([]);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [serverNowMs, setServerNowMs] = useState(0);

  // GPS state
  const [gpsCoords, setGpsCoords] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
    updatedAt: string;
  } | null>(null);
  const [gpsDenied, setGpsDenied] = useState(false);

  // Modals & actions
  const [confirmOrder, setConfirmOrder] = useState<any | null>(null);
  const [takingOrder, setTakingOrder] = useState(false);
  const [releasingResId, setReleasingResId] = useState<string | null>(null);
  const [sharingPoolId, setSharingPoolId] = useState<string | null>(null);
  const [deliveryPins, setDeliveryPins] = useState<Record<string, string>>({});
  const [verifyingPkgId, setVerifyingPkgId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const idempKeyRef = useRef<string>('');

  const loadMarketplace = useCallback(
    async (coords?: { lat: number; lng: number } | null, quiet = false) => {
      try {
        if (!quiet) setLoading(true);
        else setRefreshing(true);

        const dashRes = await fetch('/api/partner/dashboard', { cache: 'no-store' });
        const dashData = await dashRes.json();
        if (!dashRes.ok) {
          setLoading(false);
          setRefreshing(false);
          return;
        }

        setKyc(dashData.kyc || null);
        setProfile(dashData.profile || null);
        setChecklist(dashData.checklist || null);
        const isAuth = Boolean(dashData.operationalAuthorized && dashData.kyc?.status === 'VERIFIED');
        setOperationalAuthorized(isAuth);

        if (!isAuth) {
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const params = new URLSearchParams();
        const useCoords = coords ?? gpsCoords;
        if (useCoords) {
          params.set('lat', String(useCoords.lat));
          params.set('lng', String(useCoords.lng));
        }
        if (selectedDest) params.set('destination', selectedDest);
        if (selectedShop) params.set('shopId', selectedShop);

        const res = await fetch(`/api/partner/available-orders?${params.toString()}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (res.ok) {
          if (data.serverNow) {
            const srvMs = new Date(data.serverNow).getTime();
            setClockOffsetMs(srvMs - Date.now());
            setServerNowMs(srvMs);
          }
          setIsAvailableOnline(data.isAvailableOnline !== false);
          setAvailableOrders(data.availableOrders || []);
          setDestinations(data.destinations || []);
          setShops(data.shops || []);
          setMyPickups(data.myPickups || []);
          setActiveDeliveries(data.activeDeliveries || []);

          if ((data.myPickups || []).length > 0 && activeTab === 'available' && !quiet) {
            setActiveTab('pickups');
          } else if ((data.activeDeliveries || []).length > 0 && (data.myPickups || []).length === 0 && activeTab === 'available' && !quiet) {
            setActiveTab('deliveries');
          }
        }
      } catch {
        setBannerMsg({ type: 'err', text: 'Network error loading orders. Tap Refresh to retry.' });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [gpsCoords, selectedDest, selectedShop, activeTab]
  );

  useEffect(() => {
    if (user) {
      void loadMarketplace();
    }
  }, [user, selectedDest, selectedShop]); // eslint-disable-line react-hooks/exhaustive-deps

  // 1-second timer for countdown display (computed strictly from server expiresAt + clockOffsetMs)
  useEffect(() => {
    const id = setInterval(() => {
      setServerNowMs(Date.now() + clockOffsetMs);
    }, 1000);
    return () => clearInterval(id);
  }, [clockOffsetMs]);

  const requestGpsLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsDenied(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsDenied(false);
        const next = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          updatedAt: new Date().toLocaleTimeString(),
        };
        setGpsCoords(next);
        await fetch('/api/partner/availability', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            latitude: next.lat,
            longitude: next.lng,
            accuracyMeters: next.accuracy,
          }),
        }).catch(() => {});
        void loadMarketplace(next, true);
      },
      () => {
        setGpsDenied(true);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const toggleOnline = async () => {
    const next = !isAvailableOnline;
    setIsAvailableOnline(next);
    await fetch('/api/partner/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isAvailableOnline: next }),
    }).catch(() => {});
  };

  const handleConfirmTakeOrder = async () => {
    if (!confirmOrder) return;
    setTakingOrder(true);
    setBannerMsg(null);
    const idemp =
      idempKeyRef.current ||
      `od-${confirmOrder.orderId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    idempKeyRef.current = idemp;

    try {
      const res = await fetch('/api/partner/orders/take', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderIds: [confirmOrder.orderId],
          idempotencyKey: idemp,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerMsg({ type: 'err', text: data.error || 'Could not reserve order.' });
        setConfirmOrder(null);
        idempKeyRef.current = '';
        await loadMarketplace(undefined, true);
        return;
      }
      setBannerMsg({
        type: 'ok',
        text: data.message || 'Order reserved! Collect within 20 minutes.',
      });
      setConfirmOrder(null);
      idempKeyRef.current = '';
      setActiveTab('pickups');
      await loadMarketplace(undefined, true);
    } catch {
      setBannerMsg({ type: 'err', text: 'Network error. Please retry.' });
    } finally {
      setTakingOrder(false);
    }
  };

  const handleReleaseReservation = async (reservationId: string) => {
    if (!window.confirm('Release this order back to Available Orders?')) return;
    setReleasingResId(reservationId);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/partner/reservations/${reservationId}/release`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Partner released before pickup' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerMsg({ type: 'err', text: data.error || 'Could not release order.' });
      } else {
        setBannerMsg({ type: 'ok', text: 'Order released back to Available Orders.' });
        setActiveTab('available');
        await loadMarketplace(undefined, true);
      }
    } catch {
      setBannerMsg({ type: 'err', text: 'Network error releasing order.' });
    } finally {
      setReleasingResId(null);
    }
  };

  const toggleLiveGpsToShop = async (poolId: string) => {
    if (sharingPoolId === poolId) {
      await fetch('/api/partner/location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ poolId, latitude: gpsCoords?.lat || 0, longitude: gpsCoords?.lng || 0, isSharingActive: false }),
      }).catch(() => {});
      setSharingPoolId(null);
      return;
    }
    if (!navigator.geolocation) {
      setBannerMsg({ type: 'err', text: 'GPS is not supported on this browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await fetch('/api/partner/location', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            poolId,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy || 0),
            isSharingActive: true,
          }),
        });
        if (res.ok) {
          setSharingPoolId(poolId);
          setBannerMsg({ type: 'ok', text: 'Live approach location shared with the shop.' });
        }
      },
      () => setBannerMsg({ type: 'err', text: 'Enable GPS permission to share approach location.' })
    );
  };

  const handleVerifyDeliveryPin = async (packageId: string) => {
    const pin = (deliveryPins[packageId] || '').trim();
    if (!/^\d{6}$/.test(pin)) {
      setBannerMsg({ type: 'err', text: 'Enter the valid 6-digit Delivery PIN from the customer.' });
      return;
    }
    setVerifyingPkgId(packageId);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/partner/packages/${packageId}/verify-delivery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliveryPin: pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerMsg({ type: 'err', text: data.error || 'Invalid Delivery PIN' });
      } else {
        setBannerMsg({ type: 'ok', text: 'Delivery completed! Earnings credited to your account.' });
        await loadMarketplace(undefined, true);
      }
    } catch {
      setBannerMsg({ type: 'err', text: 'Network error confirming delivery.' });
    } finally {
      setVerifyingPkgId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#ea580c]" />
      </div>
    );
  }

  if (!operationalAuthorized || kyc?.status !== 'VERIFIED') {
    return (
      <PartnerPendingGate
        status={profile?.verificationStatus || kyc?.status || 'DRAFT'}
        decisionReason={profile?.decisionReason || kyc?.rejectionReason}
        additionalInfoRequest={profile?.additionalInfoRequest}
        checklist={checklist}
        profile={profile}
      />
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-20" data-testid="partner-on-demand-home">
      {/* Top Status & Availability Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold text-slate-900">NammaPete Partner</h1>
            <p className="text-xs text-slate-500">
              Take an order, collect within 20 minutes, and deliver.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="partner-availability-toggle"
              onClick={toggleOnline}
              className={`px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors ${
                isAvailableOnline
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              {isAvailableOnline ? t('partner.online', 'Online') : t('partner.offline', 'Offline')}
            </button>
            <button
              type="button"
              data-testid="partner-refresh-btn"
              onClick={() => void loadMarketplace(undefined, true)}
              disabled={refreshing}
              className="p-2 rounded-full border border-slate-200 hover:bg-slate-50 text-slate-700"
              aria-label="Refresh orders"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Location Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-slate-700 min-w-0">
            <MapPin className="h-4 w-4 text-[#14532D] shrink-0" />
            {gpsCoords ? (
              <span className="truncate">
                GPS active ({gpsCoords.updatedAt}
                {gpsCoords.accuracy ? ` · ±${gpsCoords.accuracy}m` : ''})
              </span>
            ) : gpsDenied ? (
              <span className="text-amber-700">
                GPS permission unavailable — browsing all eligible orders (distance estimates hidden)
              </span>
            ) : (
              <span>Share GPS to sort orders by nearest shop</span>
            )}
          </div>
          <button
            type="button"
            onClick={requestGpsLocation}
            className="text-xs font-bold text-[#14532D] hover:underline shrink-0"
          >
            {gpsCoords ? 'Update GPS' : 'Use Current GPS'}
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div
          className={`rounded-xl p-3 text-xs font-semibold flex items-center gap-2 border ${
            bannerMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {bannerMsg.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{bannerMsg.text}</span>
        </div>
      )}

      {/* Three Primary Sections */}
      <div className="grid grid-cols-3 gap-2 bg-white border border-[#A3B8A5] p-1.5 rounded-2xl shadow-sm">
        <button
          type="button"
          data-testid="tab-available-orders"
          onClick={() => setActiveTab('available')}
          className={`py-2.5 px-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'available'
              ? 'bg-[#F8F9F5] text-[#14532D] border-2 border-[#14532D] shadow-sm'
              : 'text-slate-600 border-2 border-transparent hover:text-slate-900'
          }`}
        >
          {t('partner.availableOrders', 'Available Orders')} ({availableOrders.length})
        </button>
        <button
          type="button"
          data-testid="tab-my-pickups"
          onClick={() => setActiveTab('pickups')}
          className={`py-2.5 px-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'pickups'
              ? 'bg-[#F8F9F5] text-[#14532D] border-2 border-[#14532D] shadow-sm'
              : 'text-slate-600 border-2 border-transparent hover:text-slate-900'
          }`}
        >
          {t('partner.myPickups', 'My Pickups')} ({myPickups.length})
        </button>
        <button
          type="button"
          data-testid="tab-active-deliveries"
          onClick={() => setActiveTab('deliveries')}
          className={`py-2.5 px-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'deliveries'
              ? 'bg-[#F8F9F5] text-[#14532D] border-2 border-[#14532D] shadow-sm'
              : 'text-slate-600 border-2 border-transparent hover:text-slate-900'
          }`}
        >
          {t('partner.activeDeliveries', 'Active Deliveries')} ({activeDeliveries.length})
        </button>
      </div>

      {/* TAB 1: AVAILABLE ORDERS */}
      {activeTab === 'available' && (
        <div className="space-y-3">
          {/* Dynamic Convenience Filters */}
          {(destinations.length > 1 || shops.length > 1) && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedDest('');
                  setSelectedShop('');
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                  !selectedDest && !selectedShop
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                All ({availableOrders.length})
              </button>
              {destinations.map((d) => (
                <button
                  key={d.name}
                  type="button"
                  onClick={() => {
                    setSelectedDest(selectedDest === d.name ? '' : d.name);
                    setSelectedShop('');
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                    selectedDest === d.name
                      ? 'bg-[#087F8C] text-white border-[#087F8C]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {d.name} ({d.count})
                </button>
              ))}
            </div>
          )}

          {availableOrders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <Package className="h-10 w-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-800">No orders ready for pickup right now</p>
              <p className="text-xs text-slate-500">
                New orders appear here as soon as shops mark them ready.
              </p>
            </div>
          ) : (
            availableOrders.map((ord) => (
              <div
                key={ord.orderId}
                data-testid={`available-order-card-${ord.orderId}`}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-slate-900">
                        {ord.orderNumber}
                      </span>
                      {ord.isUrgentDedicated && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800">
                          URGENT DEDICATED
                        </span>
                      )}
                      {!ord.isUrgentDedicated && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800">
                          {ord.deliveryType}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-slate-900 mt-1 flex items-center gap-1.5">
                      <Store className="h-4 w-4 text-[#14532D]" />
                      {ord.shopName}
                    </p>
                    <p className="text-xs text-slate-500">{ord.shopLocality}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-base font-extrabold text-[#14532D] flex items-center justify-end">
                      <IndianRupee className="h-4 w-4" />
                      {ord.expectedCompensationRupees}
                    </span>
                    <span className="text-[10px] text-slate-500">Expected Pay</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Deliver To (Locality)</span>
                    <strong className="text-slate-900">{ord.destinationLocality}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Packages & Weight</span>
                    <strong className="text-slate-900">
                      {ord.packageCount} pkg · {ord.weightKg} kg
                    </strong>
                  </div>
                  {ord.estimatedPartnerToShopKm !== null && (
                    <div>
                      <span className="text-[10px] text-slate-500 block">Est. To Shop</span>
                      <strong className="text-slate-900">~{ord.estimatedPartnerToShopKm} km</strong>
                    </div>
                  )}
                  {ord.estimatedShopToCustomerKm !== null && (
                    <div>
                      <span className="text-[10px] text-slate-500 block">Est. Delivery Dist.</span>
                      <strong className="text-slate-900">~{ord.estimatedShopToCustomerKm} km</strong>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  data-testid={`take-order-btn-${ord.orderId}`}
                  onClick={() => setConfirmOrder(ord)}
                  disabled={!isAvailableOnline}
                  className="w-full py-3 px-4 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white font-extrabold text-sm shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <span>{t('partner.takeOrder', 'Take Order')}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: MY PICKUPS (20-MINUTE COUNTDOWN + GO TO SHOP + PICKUP PIN) */}
      {activeTab === 'pickups' && (
        <div className="space-y-3">
          {myPickups.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <Clock className="h-10 w-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-800">No active pickups</p>
              <p className="text-xs text-slate-500">
                Tap Available Orders to take an order.
              </p>
            </div>
          ) : (
            myPickups.map((res) => {
              const remainSec = Math.max(
                0,
                Math.floor((new Date(res.expiresAt).getTime() - serverNowMs) / 1000)
              );
              const urgencyClass =
                remainSec <= 60
                  ? 'bg-rose-600 text-white animate-pulse'
                  : remainSec <= 300
                  ? 'bg-orange-500 text-white'
                  : remainSec <= 600
                  ? 'bg-amber-400 text-slate-900'
                  : 'bg-[#14532D] text-white';

              return (
                <div
                  key={res.reservationId}
                  data-testid={`active-pickup-${res.reservationId}`}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4"
                >
                  {/* Server-Controlled Countdown Banner */}
                  <div className={`rounded-xl p-3 flex items-center justify-between ${urgencyClass}`}>
                    <div className="flex items-center gap-2">
                      <Clock className="h-5 w-5 shrink-0" />
                      <div>
                        <span className="text-[11px] font-bold uppercase block opacity-90">
                          Collect Within
                        </span>
                        <span className="text-xs font-semibold">
                          {remainSec === 0
                            ? 'Reservation expired — refreshing...'
                            : remainSec <= 60
                            ? 'Less than 1 minute left!'
                            : remainSec <= 300
                            ? 'Under 5 minutes remaining'
                            : remainSec <= 600
                            ? 'Under 10 minutes remaining'
                            : `Reservation ${res.reservationId}`}
                        </span>
                      </div>
                    </div>
                    <span
                      data-testid="pickup-countdown-timer"
                      className="text-2xl font-black tabular-nums"
                    >
                      {formatCountdown(remainSec)}
                    </span>
                  </div>

                  {(res.orders || []).map((ord: any) => {
                    const shopMapsUrl = buildGoogleMapsNavigationUrl(
                      ord.shopLocation?.latitude,
                      ord.shopLocation?.longitude
                    );

                    return (
                      <div key={ord._id} className="space-y-3 border-t border-slate-100 pt-3 first:border-t-0 first:pt-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold text-slate-500">
                              {ord.orderNumber}
                            </span>
                            <h3 className="text-base font-extrabold text-slate-900">
                              {ord.shopName}
                            </h3>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {ord.shopLocation?.formattedAddress || ord.shopLocation?.city}
                            </p>
                          </div>
                          <span className="text-xs font-bold text-[#14532D] bg-emerald-50 px-2.5 py-1 rounded-full">
                            Dest: {ord.deliveryLocality || ord.deliveryLocation?.city}
                          </span>
                        </div>

                        {/* Go to Shop One-Tap Navigation */}
                        {shopMapsUrl && (
                          <a
                            href={shopMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid="go-to-shop-btn"
                            className="w-full py-3 px-4 rounded-xl bg-[#087F8C] hover:bg-teal-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm"
                          >
                            <Navigation className="h-4 w-4" />
                            <span>{t('partner.goToShop', 'Go to Shop')}</span>
                          </a>
                        )}

                        {/* Consent-based Live Approach GPS */}
                        <button
                          type="button"
                          onClick={() => void toggleLiveGpsToShop(res.routePoolId)}
                          className="w-full py-2 px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2"
                        >
                          <Radio className="h-3.5 w-3.5 text-emerald-600" />
                          <span>
                            {sharingPoolId === res.routePoolId
                              ? 'Stop Sharing Approach GPS'
                              : 'Share Approach GPS with Shop'}
                          </span>
                        </button>

                        {/* Scoped Pickup PINs */}
                        <div className="space-y-2">
                          {(ord.packages || []).map((pkg: any) => (
                            <div
                              key={pkg.packageId}
                              className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-center justify-between"
                            >
                              <div>
                                <span className="text-[10px] font-bold text-amber-800 uppercase block">
                                  Show Pickup PIN to Shop ({pkg.packageId})
                                </span>
                                <span className="text-xs text-slate-700">
                                  Status: {pkg.custodyState}
                                </span>
                              </div>
                              <span
                                data-testid={`pickup-pin-${pkg.packageId}`}
                                className="text-xl font-black tracking-widest text-slate-900 bg-white px-3 py-1 rounded-lg border border-amber-300"
                              >
                                {pkg.pickupPin || 'VERIFIED'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    data-testid={`release-reservation-btn-${res.reservationId}`}
                    onClick={() => void handleReleaseReservation(res.reservationId)}
                    disabled={releasingResId === res.reservationId}
                    className="w-full py-2.5 px-4 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>
                      {releasingResId === res.reservationId
                        ? 'Releasing...'
                        : t('partner.releaseOrder', 'Release Order')}
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: ACTIVE DELIVERIES (GO TO CUSTOMER + DELIVERY PIN) */}
      {activeTab === 'deliveries' && (
        <div className="space-y-3">
          {activeDeliveries.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <ShieldCheck className="h-10 w-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-800">No active deliveries</p>
              <p className="text-xs text-slate-500">
                Once a shop verifies your Pickup PIN, your order moves here for customer delivery.
              </p>
            </div>
          ) : (
            activeDeliveries.map((ord) => {
              const custMapsUrl = buildGoogleMapsNavigationUrl(
                ord.deliveryLocation?.latitude,
                ord.deliveryLocation?.longitude
              );
              return (
                <div
                  key={ord._id}
                  data-testid={`active-delivery-${ord._id}`}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-emerald-700">
                        {ord.orderNumber} · PICKED UP
                      </span>
                      <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                        Deliver to {ord.customerName || 'Customer'}
                      </h3>
                      <p className="text-xs text-slate-700 mt-1">
                        {ord.deliveryLocation?.formattedAddress}
                      </p>
                      {ord.deliveryLocation?.landmark && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          Landmark: {ord.deliveryLocation.landmark}
                        </p>
                      )}
                      {ord.customerPhone && (
                        <p className="text-xs font-semibold text-slate-800 mt-1">
                          Phone: {ord.customerPhone}
                        </p>
                      )}
                    </div>
                  </div>

                  {custMapsUrl && (
                    <a
                      href={custMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="go-to-customer-btn"
                      className="w-full py-3 px-4 rounded-xl bg-[#14532D] hover:bg-green-900 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm"
                    >
                      <Navigation className="h-4 w-4" />
                      <span>{t('partner.goToCustomer', 'Go to Customer')}</span>
                    </a>
                  )}

                  {(ord.packages || []).map((pkg: any) => (
                    <div
                      key={pkg.packageId}
                      className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <strong className="text-slate-900">{pkg.packageId}</strong>
                        <span className="text-slate-600">{pkg.custodyState}</span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={deliveryPins[pkg.packageId] || ''}
                          onChange={(e) =>
                            setDeliveryPins((prev) => ({
                              ...prev,
                              [pkg.packageId]: e.target.value.replace(/\D/g, ''),
                            }))
                          }
                          placeholder="6-digit Delivery PIN"
                          className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold tracking-widest bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleVerifyDeliveryPin(pkg.packageId)}
                          disabled={verifyingPkgId === pkg.packageId}
                          className="px-4 py-2 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white font-bold text-xs shrink-0 disabled:opacity-50"
                        >
                          {verifyingPkgId === pkg.packageId
                            ? 'Verifying...'
                            : t('partner.completeDelivery', 'Complete Delivery')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Optional Advanced Features Link */}
      <div className="text-center pt-2">
        <Link
          href="/partner/trips"
          className="text-xs font-semibold text-slate-500 hover:text-slate-800 underline"
        >
          Optional: Trip Declaration &amp; Route-Based Pooling →
        </Link>
      </div>

      {/* Take Order Confirmation Modal */}
      {confirmOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4">
          <div
            data-testid="take-order-modal"
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <h2 className="text-base font-extrabold text-slate-900">
              Confirm Order Pickup
            </h2>
            <div className="space-y-1.5 text-xs text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-200">
              <p>
                <strong>Shop:</strong> {confirmOrder.shopName} ({confirmOrder.shopLocality})
              </p>
              <p>
                <strong>Destination:</strong> {confirmOrder.destinationLocality}
              </p>
              <p>
                <strong>Packages:</strong> {confirmOrder.packageCount} pkg ({confirmOrder.weightKg} kg)
              </p>
              <p>
                <strong>Expected Pay:</strong> ₹{confirmOrder.expectedCompensationRupees}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-semibold text-amber-900 flex items-start gap-2">
              <Clock className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                {t(
                  'partner.pickupWarning20m',
                  'You must collect this order within 20 minutes. Otherwise, it will automatically become available to other delivery partners.'
                )}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmOrder(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-take-order-btn"
                onClick={() => void handleConfirmTakeOrder()}
                disabled={takingOrder}
                className="flex-1 py-2.5 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs font-extrabold disabled:opacity-50"
              >
                {takingOrder ? 'Reserving...' : 'Confirm & Take Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
