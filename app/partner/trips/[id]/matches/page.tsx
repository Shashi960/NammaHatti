'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { RouteMap } from '@/components/maps/RouteMap';
import { ShopMap } from '@/components/maps/ShopMap';
import {
  MapPin,
  Clock,
  Package,
  ArrowRight,
  Loader2,
  Info,
  ShieldCheck,
  AlertTriangle,
  Store,
  Navigation,
  ExternalLink,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronUp,
  Compass,
  Route as RouteIcon,
} from 'lucide-react';

export default function TripMatchesPage() {
  const params = useParams<{ id: string }>();
  const tripId = params?.id;
  const router = useRouter();

  const [trip, setTrip] = useState<any>(null);
  const [routeSummary, setRouteSummary] = useState<any>(null);
  const [destinationGroups, setDestinationGroups] = useState<any[]>([]);
  const [explanations, setExplanations] = useState<any[]>([]);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [expandedShopIds, setExpandedShopIds] = useState<Record<string, boolean>>({});
  const [showRouteMap, setShowRouteMap] = useState(false);
  const [mapPreviewShop, setMapPreviewShop] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState('');

  const loadOpportunities = useCallback(async () => {
    if (!tripId) return;
    try {
      setLoading(true);
      setError('');
      const res = await fetch(`/api/partner/opportunities?tripId=${encodeURIComponent(tripId)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to load destination delivery opportunities');
        return;
      }
      setTrip(data.trip);
      setRouteSummary(data.routeSummary || null);
      const groups = Array.isArray(data.destinationGroups) ? data.destinationGroups : [];
      setDestinationGroups(groups);
      setExplanations(Array.isArray(data.explanations) ? data.explanations : []);

      // Expand first shop groups by default for clarity
      const expandedInit: Record<string, boolean> = {};
      for (const g of groups) {
        for (const sg of g.shopGroups || []) {
          expandedInit[`${g.destinationLocalityKey}:${sg.shopId}`] = true;
        }
      }
      setExpandedShopIds(expandedInit);
      setSelectedOrderIds([]);
    } catch {
      setError('Network error while loading delivery opportunities');
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    void loadOpportunities();
  }, [loadOpportunities]);

  const allOrderObjects = useMemo(() => {
    const map = new Map<string, any>();
    for (const grp of destinationGroups) {
      for (const sg of grp.shopGroups || []) {
        for (const ord of sg.orders || []) {
          map.set(ord._id, ord);
        }
      }
    }
    return map;
  }, [destinationGroups]);

  const toggleOrder = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const toggleIdsBatch = (ids: string[]) => {
    if (ids.length === 0) return;
    setSelectedOrderIds((prev) => {
      const allSelected = ids.every((id) => prev.includes(id));
      if (allSelected) {
        return prev.filter((id) => !ids.includes(id));
      }
      return Array.from(new Set([...prev, ...ids]));
    });
  };

  const selectionStats = useMemo(() => {
    let packages = 0;
    let weightKg = 0;
    let earnings = 0;
    const shops = new Set<string>();

    for (const oid of selectedOrderIds) {
      const ord = allOrderObjects.get(oid);
      if (!ord) continue;
      packages += Number(ord.packageCount || 0);
      weightKg += Number(ord.totalWeightKg || 0);
      earnings += Number(ord.travellerEarnings || 0);
      shops.add(ord.shopId);
    }

    const remPkg = trip ? Math.max(0, (trip.maxPackageCapacity || 0) - (trip.currentPackageCount || 0)) : 0;
    const remWt = trip ? Math.max(0, (trip.maxWeightKg || 0) - (trip.currentWeightKg || 0)) : 0;
    const exceedsCapacity = packages > remPkg || weightKg > remWt + 0.001;

    return {
      orderCount: selectedOrderIds.length,
      shopCount: shops.size,
      packages,
      weightKg: Math.round(weightKg * 100) / 100,
      earnings,
      remPkg,
      remWt: Math.round(remWt * 100) / 100,
      exceedsCapacity,
    };
  }, [selectedOrderIds, allOrderObjects, trip]);

  const handleAcceptSelected = async () => {
    if (selectedOrderIds.length === 0 || selectionStats.exceedsCapacity) return;
    setAccepting(true);
    setError('');
    try {
      const res = await fetch('/api/partner/assignments/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tripId,
          orderIds: selectedOrderIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not accept selected orders');
        if (res.status === 409) {
          await loadOpportunities();
        }
        setAccepting(false);
        return;
      }

      if (data.routePool?._id) {
        router.push(`/partner/route-pools/${data.routePool._id}`);
      } else {
        await loadOpportunities();
      }
    } catch {
      setError('Network error while accepting selected delivery assignments');
      setAccepting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-4 space-y-2 text-slate-500">
        <Loader2 className="h-8 w-8 animate-spin text-[#ea580c]" />
        <span className="text-xs font-semibold">
          Evaluating corridor geometry & grouping compatible destination orders...
        </span>
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="mx-auto max-w-2xl p-8 text-center space-y-3">
        <AlertTriangle className="mx-auto h-10 w-10 text-rose-500" />
        <p className="text-sm font-bold text-slate-900">{error || 'Trip not available'}</p>
        <Link
          href="/partner/trips"
          className="inline-block rounded-full bg-[#0f766e] px-5 py-2 text-xs font-bold text-white"
        >
          Back to My Trips
        </Link>
      </div>
    );
  }

  const previewShopsList = destinationGroups.flatMap((g) =>
    (g.shopGroups || []).map((sg: any) => ({
      _id: sg.shopId,
      businessName: sg.shopName,
      category: 'Verified Pickup',
      address: sg.address,
      location: sg.location,
      verificationStatus: sg.verificationStatus,
      distanceKm: sg.distanceFromOriginKm,
      openingTime: sg.openingTime,
      closingTime: sg.closingTime,
      rating: null,
      reviewCount: 0,
      minOrderAmount: 0,
      images: [],
      phone: '',
      email: '',
      contactName: '',
      ownerId: '',
      createdAt: '',
    }))
  );

  return (
    <div className="mx-auto max-w-6xl px-3 sm:px-6 py-6 pb-28 space-y-6">
      {/* Declared Trip Corridor Summary Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#ea580c]">
              Destination-Wise Delivery Opportunities
            </p>
            <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 flex flex-wrap items-center gap-1.5 mt-0.5">
              <span>{trip.origin?.city || 'Origin'}</span>
              <ArrowRight className="h-4 w-4 text-slate-400" />
              <span>{trip.destination?.city || 'Destination'}</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {trip.origin?.formattedAddress} → {trip.destination?.formattedAddress}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowRouteMap((v) => !v)}
            data-testid="view-trip-route-btn"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0f766e] px-4 py-1.5 text-xs font-bold text-[#0f766e] hover:bg-teal-50"
          >
            <RouteIcon className="h-3.5 w-3.5" />
            <span>{showRouteMap ? 'Hide Trip Route' : 'View Trip Route'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2 text-[11px]">
          <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
            Date: {trip.travelDate} ({trip.departureTime} – {trip.estimatedArrivalTime})
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
            Remaining Capacity: {selectionStats.remPkg} pkg · {selectionStats.remWt} kg
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
            Max Detour: {trip.maxDetourKm ?? 5} km
          </span>
          {routeSummary && (
            <span className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 font-semibold text-amber-900">
              Corridor: ~{routeSummary.distanceKm} km{' '}
              {routeSummary.isEstimate ? '(straight-line estimate)' : '(verified road route)'}
            </span>
          )}
        </div>

        {showRouteMap && (
          <div className="pt-2 space-y-2">
            <RouteMap
              origin={trip.origin}
              destination={trip.destination}
              pickupStops={previewShopsList.map((s: any) => ({
                shopId: s._id,
                shopName: s.businessName,
                shopAddress: s.address,
                location: s.location,
                orderIds: [],
                packageCount: 1,
                isPickedUp: false,
              }))}
              height="280px"
            />
            {previewShopsList.length > 0 && (
              <ShopMap
                shops={previewShopsList as any}
                userLocation={{
                  latitude: trip.origin.latitude,
                  longitude: trip.origin.longitude,
                }}
                height="240px"
              />
            )}
          </div>
        )}
      </div>

      {error && (
        <div
          data-testid="opportunity-error-banner"
          className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadOpportunities()}
            className="rounded-full bg-rose-600 px-3 py-1 text-[11px] font-bold text-white"
          >
            Refresh
          </button>
        </div>
      )}

      {/* Privacy Notice */}
      <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-900 flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-[#0f766e] shrink-0" />
        <span>
          Customer exact street addresses and contact details remain hidden until you confirm acceptance. Selection does not reserve orders until accepted.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Destination Groups -> Shop Groups -> Selectable Orders */}
        <div className="lg:col-span-8 space-y-5">
          {destinationGroups.map((destGrp) => {
            const destOrderIds: string[] = (destGrp.shopGroups || []).flatMap((sg: any) =>
              (sg.orders || []).map((o: any) => o._id)
            );
            const allDestSelected =
              destOrderIds.length > 0 && destOrderIds.every((id) => selectedOrderIds.includes(id));

            return (
              <div
                key={destGrp.destinationLocalityKey}
                data-testid={`dest-group-${destGrp.destinationLocalityKey}`}
                className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden"
              >
                {/* Destination Group Header */}
                <div className="bg-slate-900 text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Compass className="h-4 w-4 text-teal-300 shrink-0" />
                      <h2 className="font-extrabold text-sm sm:text-base">
                        Destination: {destGrp.destinationLabel}
                      </h2>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1">
                      {destGrp.orderCount} compatible order{destGrp.orderCount > 1 ? 's' : ''} ·{' '}
                      {destGrp.pickupShopCount} shop{destGrp.pickupShopCount > 1 ? 's' : ''} ·{' '}
                      {destGrp.totalPackages} pkg · {destGrp.totalWeightKg} kg · Detour est. ~
                      {destGrp.estimatedMaxDetourKm} km · Est. Payout ₹{destGrp.estimatedEarningsTotal}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {destGrp.googleMapsDestinationAreaUrl && (
                      <a
                        href={destGrp.googleMapsDestinationAreaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/25"
                      >
                        <MapPin className="h-3 w-3" />
                        <span>View Destination</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      data-testid={`select-dest-${destGrp.destinationLocalityKey}`}
                      onClick={() => toggleIdsBatch(destOrderIds)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-bold transition-colors ${
                        allDestSelected
                          ? 'bg-[#ea580c] text-white'
                          : 'bg-white text-slate-900 hover:bg-teal-50'
                      }`}
                    >
                      {allDestSelected ? (
                        <CheckSquare className="h-3.5 w-3.5" />
                      ) : (
                        <Square className="h-3.5 w-3.5" />
                      )}
                      <span>{allDestSelected ? 'All in Group Selected' : 'Select Entire Group'}</span>
                    </button>
                  </div>
                </div>

                {/* Shop Pickup Groups inside this Destination */}
                <div className="divide-y divide-slate-200 p-3 sm:p-4 space-y-4">
                  {(destGrp.shopGroups || []).map((sg: any) => {
                    const sgOrderIds: string[] = (sg.orders || []).map((o: any) => o._id);
                    const allShopSelected =
                      sgOrderIds.length > 0 && sgOrderIds.every((id) => selectedOrderIds.includes(id));
                    const shopExpandKey = `${destGrp.destinationLocalityKey}:${sg.shopId}`;
                    const isExpanded = Boolean(expandedShopIds[shopExpandKey]);

                    return (
                      <div key={sg.shopId} className="pt-3 first:pt-0 space-y-3">
                        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Store className="h-4 w-4 text-[#0f766e]" />
                              <h3 className="font-bold text-xs sm:text-sm text-slate-900">
                                {sg.shopName}
                              </h3>
                              <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-bold text-[#0f766e]">
                                ✓ Verified Shop
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600">{sg.address}</p>
                            <p className="text-[11px] text-slate-500">
                              ~{sg.distanceFromOriginKm} km from origin (est.) ·{' '}
                              {sg.orderCount} order{sg.orderCount > 1 ? 's' : ''} ({sg.packageCount} pkg · {sg.totalWeightKg} kg)
                              {sg.openingTime && sg.closingTime ? ` · Open ${sg.openingTime}–${sg.closingTime}` : ''}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {sg.googleMapsNavigationUrl && (
                              <a
                                href={sg.googleMapsNavigationUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid={`goto-shop-${sg.shopId}`}
                                className="inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800"
                              >
                                <Navigation className="h-3 w-3" />
                                <span>Go to Shop</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setMapPreviewShop(sg)}
                              className="rounded-full border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              Map Pin
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleIdsBatch(sgOrderIds)}
                              className={`rounded-full px-3 py-1.5 text-[11px] font-bold border ${
                                allShopSelected
                                  ? 'bg-[#ea580c] text-white border-[#ea580c]'
                                  : 'bg-white text-slate-800 border-slate-300 hover:border-[#0f766e]'
                              }`}
                            >
                              {allShopSelected ? '✓ Shop Selected' : 'Select Shop'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedShopIds((prev) => ({
                                  ...prev,
                                  [shopExpandKey]: !isExpanded,
                                }))
                              }
                              aria-label="Toggle shop orders"
                              className="p-1 text-slate-500 hover:text-slate-900"
                            >
                              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="space-y-2 pl-1 sm:pl-3">
                            {(sg.orders || []).map((ord: any) => {
                              const checked = selectedOrderIds.includes(ord._id);
                              return (
                                <label
                                  key={ord._id}
                                  data-testid={`select-order-${ord._id}`}
                                  className={`block cursor-pointer rounded-xl border p-3 transition-all ${
                                    checked
                                      ? 'border-[#0f766e] bg-teal-50/40 ring-1 ring-[#0f766e]'
                                      : 'border-slate-200 bg-white hover:border-slate-300'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-2.5">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleOrder(ord._id)}
                                        className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0f766e]"
                                      />
                                      <div className="space-y-0.5 text-xs">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="font-bold text-slate-900">
                                            Order #{ord.orderNumber}
                                          </span>
                                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                            {ord.orderStatus.replace(/_/g, ' ')}
                                          </span>
                                          <span className="text-[11px] font-semibold text-slate-500">
                                            {ord.packageCount} pkg · {ord.totalWeightKg} kg
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-600">
                                          Drop Area: {ord.deliveryArea?.city}
                                          {ord.deliveryArea?.postalCode ? ` (${ord.deliveryArea.postalCode})` : ''}{' '}
                                          · Exact address unlocked after acceptance
                                        </p>
                                        <p className="text-[11px] text-slate-500">
                                          Items: {(ord.items || []).map((i: any) => `${i.name} × ${i.quantity}`).join(', ')}
                                        </p>
                                        {ord.deliveryDeadlineAt && (
                                          <p className="text-[10px] text-amber-800 font-semibold flex items-center gap-1">
                                            <Clock className="h-3 w-3" />
                                            <span>Deadline: {new Date(ord.deliveryDeadlineAt).toLocaleString()}</span>
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    <div className="text-right shrink-0">
                                      <span className="text-sm font-black text-[#0f766e]">
                                        +₹{ord.travellerEarnings}
                                      </span>
                                      <span className="block text-[10px] text-slate-400">payout est.</span>
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {destinationGroups.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2 text-slate-500">
              <Package className="mx-auto h-9 w-9 text-slate-300" />
              <p className="font-bold text-slate-800">No compatible ready destination groups found</p>
              <p className="text-xs max-w-md mx-auto">
                Orders must be marked READY_FOR_PICKUP by verified shops, have valid package weights, fit along your corridor detour cap, and deliver inside your verified residential locality radius.
              </p>
            </div>
          )}

          {/* Corridor Audit Reasons */}
          {explanations.length > 0 && (
            <details className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm text-xs">
              <summary className="cursor-pointer font-bold text-slate-700 flex items-center gap-1.5">
                <Info className="h-4 w-4 text-[#0f766e]" />
                <span>Corridor Matching Audit Log ({explanations.length} evaluated)</span>
              </summary>
              <div className="mt-3 space-y-2">
                {explanations.map((exp, idx) => (
                  <div key={idx} className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                    <div className="flex justify-between font-semibold">
                      <span>Order #{exp.orderNumber || 'Order'}</span>
                      <span className={exp.matched ? 'text-emerald-700' : 'text-rose-600'}>
                        {exp.matched ? '✓ ELIGIBLE' : '✕ EXCLUDED'}
                      </span>
                    </div>
                    <ul className="mt-1 text-[11px] text-slate-500 space-y-0.5">
                      {(exp.reasons || []).map((r: string, ri: number) => (
                        <li key={ri}>• {r}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>

        {/* Sticky Acceptance Summary Panel */}
        <div className="lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 sticky top-[72px]">
            <h2 className="font-extrabold text-sm text-slate-900 border-b border-slate-100 pb-2">
              Selection & Capacity Summary
            </h2>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Selected Orders:</span>
                <span className="font-bold text-slate-900">{selectionStats.orderCount}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Pickup Shops:</span>
                <span className="font-bold text-slate-900">{selectionStats.shopCount}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Packages:</span>
                <span
                  className={`font-bold ${
                    selectionStats.packages > selectionStats.remPkg ? 'text-rose-600' : 'text-slate-900'
                  }`}
                >
                  {selectionStats.packages} / {selectionStats.remPkg} remaining
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Total Weight:</span>
                <span
                  className={`font-bold ${
                    selectionStats.weightKg > selectionStats.remWt ? 'text-rose-600' : 'text-slate-900'
                  }`}
                >
                  {selectionStats.weightKg} kg / {selectionStats.remWt} kg remaining
                </span>
              </div>
              <div className="border-t border-slate-100 pt-2 flex justify-between text-sm font-black text-slate-900">
                <span>Estimated Earnings:</span>
                <span className="text-[#0f766e]">₹{selectionStats.earnings}</span>
              </div>
            </div>

            {selectionStats.exceedsCapacity && (
              <div
                data-testid="capacity-warning-banner"
                className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] font-semibold text-rose-700"
              >
                Selected orders exceed your remaining package slots or weight capacity. Deselect an item to proceed.
              </div>
            )}

            <button
              type="button"
              data-testid="accept-selected-orders-btn"
              onClick={() => void handleAcceptSelected()}
              disabled={
                accepting || selectionStats.orderCount === 0 || selectionStats.exceedsCapacity
              }
              className="w-full flex items-center justify-center gap-2 rounded-full bg-[#ea580c] hover:bg-orange-700 py-3 px-4 text-xs font-bold text-white shadow-md transition-colors disabled:opacity-50"
            >
              {accepting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Locking Assignment...</span>
                </>
              ) : (
                <>
                  <span>Confirm & Accept ({selectionStats.orderCount} Orders)</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Single Shop Map Modal */}
      {mapPreviewShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900">{mapPreviewShop.shopName}</h3>
                <p className="text-[11px] text-slate-500">{mapPreviewShop.address}</p>
              </div>
              <button
                type="button"
                onClick={() => setMapPreviewShop(null)}
                className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700"
              >
                Close
              </button>
            </div>
            <ShopMap
              shops={[
                {
                  _id: mapPreviewShop.shopId,
                  businessName: mapPreviewShop.shopName,
                  category: 'Verified Pickup',
                  address: mapPreviewShop.address,
                  location: mapPreviewShop.location,
                  verificationStatus: mapPreviewShop.verificationStatus,
                  openingTime: mapPreviewShop.openingTime,
                  closingTime: mapPreviewShop.closingTime,
                  rating: null,
                  reviewCount: 0,
                  minOrderAmount: 0,
                  images: [],
                  phone: '',
                  email: '',
                  contactName: '',
                  ownerId: '',
                  createdAt: '',
                } as any,
              ]}
              height="260px"
            />
          </div>
        </div>
      )}
    </div>
  );
}
