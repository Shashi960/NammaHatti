'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Route, Loader2, Navigation, Compass, AlertTriangle, CheckCircle, RefreshCw } from 'lucide-react';

export default function AdminRoutePoolsPage() {
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<'pools' | 'trips' | 'destinations' | 'flagged'>('pools');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMonitoring = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await fetch('/api/admin/monitoring');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Failed to load monitoring data');
      } else {
        setData(d);
      }
    } catch {
      setError('Network error loading monitoring console');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMonitoring();
  }, [loadMonitoring]);

  const summary = data?.summary || {};
  const pools: any[] = data?.routePools || [];
  const activeTrips: any[] = data?.activeTrips || [];
  const destGroups: any[] = data?.availableDestinationGroups || [];
  const flaggedOrders: any[] = data?.flaggedOrders || [];

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Route className="h-6 w-6 text-[#0f766e]" />
            <span>Route Pools & Operations Monitor</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time database telemetry across declared trips, destination demand groups, accepted route pools, and flagged assignments.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadMonitoring()}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Database-Derived Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400">Active Trips</span>
          <p className="text-xl font-black text-slate-900 mt-1">{summary.activeTripsCount ?? 0}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400">Dest. Groups</span>
          <p className="text-xl font-black text-slate-900 mt-1">{summary.availableDestinationGroupsCount ?? 0}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400">Unassigned Ready</span>
          <p className="text-xl font-black text-[#0f766e] mt-1">{summary.unassignedReadyOrdersCount ?? 0}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400">Accepted Pools</span>
          <p className="text-xl font-black text-[#ea580c] mt-1">{summary.acceptedPoolsCount ?? 0}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400">Pool Conflicts</span>
          <p className={`text-xl font-black mt-1 ${(summary.conflictingAssignmentsCount || 0) > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
            {summary.conflictingAssignmentsCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <span className="text-[10px] font-bold uppercase text-slate-400">Flagged Orders</span>
          <p className={`text-xl font-black mt-1 ${(summary.flaggedResolutionsCount || 0) > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
            {summary.flaggedResolutionsCount ?? 0}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={() => setTab('pools')}
          className={`rounded-full px-4 py-1.5 font-bold ${
            tab === 'pools' ? 'bg-[#0f766e] text-white' : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          Route Pools ({pools.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('trips')}
          className={`rounded-full px-4 py-1.5 font-bold ${
            tab === 'trips' ? 'bg-[#0f766e] text-white' : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          Active Declared Trips ({activeTrips.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('destinations')}
          className={`rounded-full px-4 py-1.5 font-bold ${
            tab === 'destinations' ? 'bg-[#0f766e] text-white' : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          Destination Demand Groups ({destGroups.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('flagged')}
          className={`rounded-full px-4 py-1.5 font-bold ${
            tab === 'flagged' ? 'bg-rose-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          Requires Resolution ({flaggedOrders.length})
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm text-xs">
          {tab === 'pools' &&
            (pools.length > 0 ? (
              pools.map((p) => (
                <div key={p._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{p.poolCode}</span>
                      <span className="font-semibold text-slate-700">
                        {p.origin?.city} → {p.destinationLabel || p.destination?.city}
                      </span>
                      {p.requiresAdminResolution && (
                        <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                          Resolution Required
                        </span>
                      )}
                    </div>
                    <p className="text-slate-500">
                      Partner: {p.travellerName || 'Unassigned'} · {p.packageCount} pkg · {p.totalWeightKg} kg ·{' '}
                      {(p.pickupStops || []).length} pickup stop(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-[#0f766e]">Est. ₹{p.estimatedEarnings}</span>
                    <span className="rounded bg-slate-100 px-2.5 py-1 font-bold text-slate-700">{p.status}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-slate-400">No route pools created yet.</div>
            ))}

          {tab === 'trips' &&
            (activeTrips.length > 0 ? (
              activeTrips.map((t) => (
                <div key={t._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Navigation className="h-3.5 w-3.5 text-[#ea580c]" />
                      <span>{t.travellerName} · {t.origin?.city} → {t.destination?.city}</span>
                    </p>
                    <p className="text-slate-500 mt-0.5">
                      {t.travelDate} ({t.departureTime} – {t.estimatedArrivalTime}) · {t.vehicleType} ·{' '}
                      Capacity used: {t.currentPackageCount}/{t.maxPackageCapacity} pkg, {t.currentWeightKg}/{t.maxWeightKg} kg
                    </p>
                  </div>
                  <span className="rounded bg-teal-50 px-2.5 py-1 font-bold text-[#0f766e]">{t.status}</span>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-slate-400">No active declared partner trips.</div>
            ))}

          {tab === 'destinations' &&
            (destGroups.length > 0 ? (
              destGroups.map((dg) => (
                <div key={dg.destinationLocalityKey} className="p-4 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Compass className="h-3.5 w-3.5 text-[#0f766e]" />
                      <span>{dg.destinationLabel}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">Key: {dg.destinationLocalityKey}</p>
                  </div>
                  <div className="text-right font-semibold text-slate-700">
                    <span className="block">{dg.count} ready orders</span>
                    <span className="text-[11px] text-slate-500">{dg.totalWeightKg} kg total</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-slate-400">No unassigned ready destination groups right now.</div>
            ))}

          {tab === 'flagged' &&
            (flaggedOrders.length > 0 ? (
              flaggedOrders.map((ord) => (
                <div key={ord._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-rose-800 flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Order #{ord.orderNumber} ({ord.shopName})</span>
                    </p>
                    <p className="text-slate-600 mt-0.5">
                      {ord.suspensionFlagReason || 'Delivery deadline expired while open/assigned'}
                    </p>
                  </div>
                  <span className="rounded bg-rose-50 px-2.5 py-1 font-bold text-rose-700">
                    {ord.orderStatus}
                  </span>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-emerald-700 flex items-center justify-center gap-1.5 font-semibold">
                <CheckCircle className="h-4 w-4" />
                <span>Zero conflicting or flagged assignments requiring resolution.</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
