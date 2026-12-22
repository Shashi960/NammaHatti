'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Navigation, Plus, ArrowRight, Loader2 } from 'lucide-react';
import { PartnerPendingGate } from '@/components/partner/PartnerPendingGate';

export default function PartnerTripsListPage() {
  const { user } = useAuth();
  const [trips, setTrips] = useState<any[]>([]);
  const [dashMeta, setDashMeta] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    fetch('/api/partner/dashboard')
      .then((r) => r.json())
      .then((d) => {
        setDashMeta(d);
        if (d.trips) setTrips(d.trips);
      })
      .finally(() => setLoading(false));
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

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Navigation className="h-6 w-6 text-[#ea580c]" />
            <span>My Declared Trips</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">Manage upcoming commute routes and capacities.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/partner/schedules"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <span>Recurring Schedules</span>
          </Link>
          <Link
            href="/partner/trips/new"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#ea580c] px-4 py-2 text-xs font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            <span>Declare Trip</span>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#ea580c]" />
        </div>
      ) : (
        <div className="space-y-3">
          {trips.map((t) => (
            <div key={t._id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm text-slate-900">
                  {t.origin.city} → {t.destination.city}
                </p>
                <p className="text-xs text-slate-500">
                  Date: {t.travelDate} · Depart {t.departureTime} · Capacity {t.currentPackageCount || 0}/{t.maxPackageCapacity} pkg · Weight {t.currentWeightKg || 0}/{t.maxWeightKg} kg
                </p>
              </div>
              <Link
                href={`/partner/trips/${t._id}/matches`}
                className="inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white shrink-0"
              >
                <span>Compatible Orders</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
          {trips.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-400">
              No trips declared yet.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
