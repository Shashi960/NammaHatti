'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Clock, Package, AlertTriangle, RefreshCw, Save, CheckCircle2 } from 'lucide-react';

export default function AdminDeliveryOperationsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string>('');
  const [durationSec, setDurationSec] = useState(1200);
  const [maxSimultaneous, setMaxSimultaneous] = useState(1);
  const [cooldownMin, setCooldownMin] = useState(15);
  const [abuseThreshold, setAbuseThreshold] = useState(3);
  const [stdEnabled, setStdEnabled] = useState(true);
  const [expEnabled, setExpEnabled] = useState(true);
  const [urgEnabled, setUrgEnabled] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/delivery-operations', { cache: 'no-store' });
      const d = await res.json();
      if (res.ok) {
        setData(d);
        if (d.settings) {
          setDurationSec(d.settings.pickupReservationDurationSeconds ?? 1200);
          setMaxSimultaneous(d.settings.maxSimultaneousReservations ?? 1);
          setCooldownMin(d.settings.reservationCooldownMinutes ?? 15);
          setAbuseThreshold(d.settings.reservationAbuseExpiryThreshold ?? 3);
          setStdEnabled(d.settings.standardDeliveryEnabled !== false);
          setExpEnabled(d.settings.expressDeliveryEnabled !== false);
          setUrgEnabled(d.settings.urgentDeliveryEnabled !== false);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      const res = await fetch('/api/admin/delivery-operations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pickupReservationDurationSeconds: Number(durationSec),
          maxSimultaneousReservations: Number(maxSimultaneous),
          reservationCooldownMinutes: Number(cooldownMin),
          reservationAbuseExpiryThreshold: Number(abuseThreshold),
          standardDeliveryEnabled: stdEnabled,
          expressDeliveryEnabled: expEnabled,
          urgentDeliveryEnabled: urgEnabled,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        setMsg(d.message || 'Settings saved');
        await load();
      } else {
        setMsg(d.error || 'Failed to save settings');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return <div className="p-6 text-sm text-slate-600">Loading delivery operations...</div>;
  }

  const summary = data?.summary || {};

  return (
    <div className="space-y-6" data-testid="admin-delivery-ops">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">
            Delivery Reservations &amp; Operations
          </h1>
          <p className="text-xs text-slate-500">
            Monitor 20-minute pickup reservations, expiries, voluntary releases, and configurable limits.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Available Orders', value: summary.availableOrders ?? 0 },
          { label: 'Active Reservations', value: summary.activeReservations ?? 0 },
          { label: 'Expired Reservations', value: summary.expiredReservations ?? 0 },
          { label: 'Released Reservations', value: summary.releasedReservations ?? 0 },
          { label: 'Collected Packages', value: summary.collectedPackages ?? 0 },
          { label: 'Active Deliveries', value: summary.activeDeliveries ?? 0 },
          { label: 'Completed Deliveries', value: summary.completedDeliveries ?? 0 },
          { label: 'Needs Admin Resolution', value: summary.requiresAdminResolution ?? 0 },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-3.5">
            <span className="text-[11px] font-semibold text-slate-500 block">{kpi.label}</span>
            <strong className="text-2xl font-black text-slate-900">{kpi.value}</strong>
          </div>
        ))}
      </div>

      {/* Configurable Operations Settings */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
      >
        <h2 className="text-sm font-extrabold text-slate-900">
          Reservation &amp; Delivery Policy Settings (Rule v{data?.settings?.ruleVersion || 1})
        </h2>
        {msg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            <span>{msg}</span>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 block">Pickup Duration (seconds)</span>
            <input
              type="number"
              min={120}
              max={7200}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 block">Max Active Reservations</span>
            <input
              type="number"
              min={1}
              max={10}
              value={maxSimultaneous}
              onChange={(e) => setMaxSimultaneous(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 block">Abuse Cooldown (minutes)</span>
            <input
              type="number"
              min={0}
              max={1440}
              value={cooldownMin}
              onChange={(e) => setCooldownMin(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-700 block">Expiry Abuse Threshold</span>
            <input
              type="number"
              min={1}
              max={50}
              value={abuseThreshold}
              onChange={(e) => setAbuseThreshold(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={stdEnabled} onChange={(e) => setStdEnabled(e.target.checked)} />
            Standard Delivery Enabled
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={expEnabled} onChange={(e) => setExpEnabled(e.target.checked)} />
            Express Delivery Enabled
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={urgEnabled} onChange={(e) => setUrgEnabled(e.target.checked)} />
            Urgent Delivery Enabled
          </label>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold flex items-center gap-1.5"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      {/* Active Reservations Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#F97316]" />
          Active Pickup Reservations ({(data?.activeReservations || []).length})
        </h2>
        {(data?.activeReservations || []).length === 0 ? (
          <p className="text-xs text-slate-500">No active uncollected pickup reservations.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Reservation</th>
                  <th className="py-2 pr-3">Partner</th>
                  <th className="py-2 pr-3">Orders</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.activeReservations || []).map((r: any) => (
                  <tr key={r.reservationId}>
                    <td className="py-2 pr-3 font-bold">{r.reservationId}</td>
                    <td className="py-2 pr-3">{r.partnerName}</td>
                    <td className="py-2 pr-3">{(r.orderIds || []).length}</td>
                    <td className="py-2 pr-3">{r.status}</td>
                    <td className="py-2 font-bold">{Math.floor((r.remainingSeconds || 0) / 60)}m {(r.remainingSeconds || 0) % 60}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Expired & Abuse Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Recent Expired / Released
          </h3>
          {[...(data?.expiredReservations || []), ...(data?.releasedReservations || [])]
            .slice(0, 10)
            .map((r: any) => (
              <div key={r.reservationId} className="text-xs border-b border-slate-100 pb-2 flex justify-between">
                <span>
                  <strong>{r.reservationId}</strong> · {r.partnerName}
                </span>
                <span className="font-semibold text-slate-600">{r.status}</span>
              </div>
            ))}
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Package className="h-4 w-4 text-[#087F8C]" />
            Partner Reservation Expiry Stats
          </h3>
          {(data?.partnerAbuseStats || []).map((p: any) => (
            <div key={p.partnerId} className="text-xs border-b border-slate-100 pb-2 flex justify-between">
              <span>{p.fullName}</span>
              <span>
                Expired: <strong>{p.reservationExpiryCount || 0}</strong> · Released:{' '}
                <strong>{p.voluntaryReleaseCount || 0}</strong>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
