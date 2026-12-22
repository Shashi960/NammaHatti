'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Clock, Loader2, Pause, Play, Plus, Trash2, CheckCircle2, ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { PartnerPendingGate } from '@/components/partner/PartnerPendingGate';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { Location } from '@/types/location';

const WEEKDAY_LABELS = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
];

export default function PartnerRecurringSchedulesPage() {
  const { user } = useAuth();
  const [schedules, setSchedules] = useState<any[]>([]);
  const [dashMeta, setDashMeta] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [title, setTitle] = useState('');
  const [origin, setOrigin] = useState<Location | null>(null);
  const [destination, setDestination] = useState<Location | null>(null);
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [departureTime, setDepartureTime] = useState('08:30');
  const [estimatedArrivalTime, setEstimatedArrivalTime] = useState('09:30');
  const [vehicleType, setVehicleType] = useState<'WALKING' | 'BICYCLE' | 'TWO_WHEELER' | 'FOUR_WHEELER' | 'PUBLIC_TRANSIT'>('TWO_WHEELER');
  const [maxPackageCapacity, setMaxPackageCapacity] = useState(4);
  const [maxWeightKg, setMaxWeightKg] = useState(10);
  const [maxDetourKm, setMaxDetourKm] = useState(4);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [activateDateById, setActivateDateById] = useState<Record<string, string>>({});
  const [lastActivatedTripId, setLastActivatedTripId] = useState('');

  const loadData = async () => {
    try {
      setLoading(true);
      const [dashRes, schedRes] = await Promise.all([
        fetch('/api/partner/dashboard'),
        fetch('/api/partner/schedules'),
      ]);
      const d = await dashRes.json().catch(() => ({}));
      setDashMeta(d);
      if (schedRes.ok) {
        const sd = await schedRes.json();
        setSchedules(sd.schedules || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void loadData();
  }, [user]);

  if (!loading && dashMeta && !dashMeta.operationalAuthorized) {
    return (
      <PartnerPendingGate
        status={dashMeta.profile?.verificationStatus || dashMeta.kyc?.status || 'DRAFT'}
        decisionReason={dashMeta.profile?.decisionReason}
        additionalInfoRequest={dashMeta.profile?.additionalInfoRequest}
        checklist={dashMeta.checklist}
        profile={dashMeta.profile}
      />
    );
  }

  const toggleWeekday = (w: number) => {
    setWeekdays((prev) => (prev.includes(w) ? prev.filter((x) => x !== w) : [...prev, w].sort()));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!origin || !destination) {
      setErr('Select both starting location and destination.');
      return;
    }
    if (weekdays.length === 0) {
      setErr('Select at least one weekday.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/partner/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          origin,
          destination,
          weekdays,
          departureTime,
          estimatedArrivalTime,
          vehicleType,
          maxPackageCapacity,
          maxWeightKg,
          maxDetourKm,
          startDate,
          endDate,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || 'Failed to save schedule.');
      } else {
        setMsg('Recurring commute template saved cleanly. Orders still require explicit manual confirmation.');
        setTitle('');
        await loadData();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (id: string, action: 'PAUSE' | 'RESUME' | 'DELETE') => {
    setErr('');
    setMsg('');
    const res =
      action === 'DELETE'
        ? await fetch(`/api/partner/schedules/${id}`, { method: 'DELETE' })
        : await fetch(`/api/partner/schedules/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action }),
          });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(json.error || 'Action failed');
    } else {
      await loadData();
    }
  };

  const handleActivate = async (scheduleId: string) => {
    setErr('');
    setMsg('');
    const dateVal = activateDateById[scheduleId] || new Date().toISOString().slice(0, 10);
    const res = await fetch(`/api/partner/schedules/${scheduleId}/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ travelDate: dateVal }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(json.error || 'Could not activate trip for this date');
    } else {
      setLastActivatedTripId(json.trip?._id || '');
      setMsg(`Trip confirmed for ${dateVal}. Open Compatible Matches to review & accept orders manually.`);
      await loadData();
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Calendar className="h-6 w-6 text-[#ea580c]" />
            <span>Recurring Commute Schedules</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Save regular commute templates and activate individual trips explicitly. Orders are never auto-accepted.
          </p>
        </div>
        <Link href="/partner/trips" className="text-xs font-bold text-[#0f766e] hover:underline">
          View Declared Trips →
        </Link>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-3">
          <span>{msg}</span>
          {lastActivatedTripId && (
            <Link href={`/partner/trips/${lastActivatedTripId}/matches`} className="underline font-bold shrink-0">
              Browse Compatible Orders
            </Link>
          )}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {err}
        </div>
      )}

      <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 shadow-sm text-xs">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Plus className="h-4 w-4 text-[#ea580c]" />
          <span>New Recurring Commute Template</span>
        </h2>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">Commute Label (Optional)</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Morning Office Commute"
            className="w-full rounded-lg border border-slate-300 p-2"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <LocationPicker title="Starting Location" initialLocation={origin ?? undefined} onConfirm={setOrigin} confirmButtonText="Confirm Origin" />
            {origin && <p className="text-[11px] font-semibold text-emerald-700">Origin: {origin.formattedAddress}</p>}
          </div>
          <div className="space-y-1.5">
            <LocationPicker title="Destination" initialLocation={destination ?? undefined} onConfirm={setDestination} confirmButtonText="Confirm Destination" />
            {destination && <p className="text-[11px] font-semibold text-emerald-700">Destination: {destination.formattedAddress}</p>}
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1.5">Active Weekdays</label>
          <div className="flex flex-wrap gap-2">
            {WEEKDAY_LABELS.map((w) => {
              const active = weekdays.includes(w.value);
              return (
                <button
                  key={w.value}
                  type="button"
                  onClick={() => toggleWeekday(w.value)}
                  className={`rounded-full px-3 py-1 font-bold border transition ${
                    active
                      ? 'bg-[#ea580c] text-white border-[#ea580c]'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {w.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Departure</label>
            <input type="time" value={departureTime} onChange={(e) => setDepartureTime(e.target.value)} className="w-full rounded border border-slate-300 p-2" required />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Expected Arrival</label>
            <input type="time" value={estimatedArrivalTime} onChange={(e) => setEstimatedArrivalTime(e.target.value)} className="w-full rounded border border-slate-300 p-2" required />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Start Date</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full rounded border border-slate-300 p-2" required />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">End Date</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full rounded border border-slate-300 p-2" required />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Vehicle / Mode</label>
            <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value as any)} className="w-full rounded border border-slate-300 p-2">
              <option value="TWO_WHEELER">Two Wheeler</option>
              <option value="BICYCLE">Bicycle</option>
              <option value="FOUR_WHEELER">Four Wheeler</option>
              <option value="PUBLIC_TRANSIT">Public Transit</option>
              <option value="WALKING">Walking</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Max Packages</label>
            <input type="number" min={1} max={25} value={maxPackageCapacity} onChange={(e) => setMaxPackageCapacity(Number(e.target.value))} className="w-full rounded border border-slate-300 p-2" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Max Weight (kg)</label>
            <input type="number" min={1} max={100} value={maxWeightKg} onChange={(e) => setMaxWeightKg(Number(e.target.value))} className="w-full rounded border border-slate-300 p-2" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Max Detour (km)</label>
            <input type="number" min={1} max={20} value={maxDetourKm} onChange={(e) => setMaxDetourKm(Number(e.target.value))} className="w-full rounded border border-slate-300 p-2" />
          </div>
        </div>

        <button type="submit" disabled={submitting} className="rounded-full bg-[#ea580c] px-6 py-2.5 font-bold text-white hover:bg-orange-700 disabled:opacity-50">
          {submitting ? 'Saving Template...' : 'Save Recurring Schedule'}
        </button>
      </form>

      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">Saved Commute Templates ({schedules.length})</h2>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-[#ea580c]" />
          </div>
        ) : schedules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
            No recurring commute templates created yet.
          </div>
        ) : (
          schedules.map((s) => (
            <div key={s._id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-sm text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{s.title}</h3>
                  <p className="text-slate-600 mt-0.5">
                    {s.origin?.formattedAddress} → {s.destination?.formattedAddress}
                  </p>
                  <p className="text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {s.departureTime}–{s.estimatedArrivalTime}
                    </span>
                    <span>
                      Days: {WEEKDAY_LABELS.filter((w) => (s.weekdays || []).includes(w.value)).map((w) => w.label).join(', ')}
                    </span>
                    <span>
                      Window: {s.startDate} to {s.endDate}
                    </span>
                    <span>
                      Cap: {s.maxPackageCapacity} pkgs · {s.maxWeightKg} kg · {s.maxDetourKm} km detour
                    </span>
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    s.status === 'ACTIVE'
                      ? 'bg-emerald-100 text-emerald-800'
                      : s.status === 'PAUSED'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {s.status}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={activateDateById[s._id] || new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setActivateDateById((prev) => ({ ...prev, [s._id]: e.target.value }))}
                    className="rounded border border-slate-300 px-2 py-1"
                  />
                  <button
                    type="button"
                    disabled={s.status !== 'ACTIVE'}
                    onClick={() => void handleActivate(s._id)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-3.5 py-1.5 font-bold text-white hover:bg-teal-800 disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Confirm &amp; Activate Trip</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {s.status === 'ACTIVE' ? (
                    <button
                      type="button"
                      onClick={() => void handleAction(s._id, 'PAUSE')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Pause className="h-3 w-3" /> Pause
                    </button>
                  ) : s.status === 'PAUSED' ? (
                    <button
                      type="button"
                      onClick={() => void handleAction(s._id, 'RESUME')}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      <Play className="h-3 w-3" /> Resume
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void handleAction(s._id, 'DELETE')}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
