'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Compass, ArrowRight, Plus, Loader2 } from 'lucide-react';
import { PartnerPendingGate } from '@/components/partner/PartnerPendingGate';

export default function PartnerRoutesPage() {
  const { user } = useAuth();
  const [trips, setTrips] = useState<any[]>([]);
  const [pools, setPools] = useState<any[]>([]);
  const [dashMeta, setDashMeta] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    fetch('/api/partner/dashboard')
      .then((r) => r.json())
      .then((d) => {
        setDashMeta(d);
        if (d.trips) setTrips(d.trips);
        if (d.routePools) setPools(d.routePools);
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
            <Compass className="h-6 w-6 text-[#ea580c]" />
            <span>Available Routes & Matches</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Inspect route pools and run deterministic compatibility matching against your declared trips.
          </p>
        </div>
        <Link
          href="/partner/trips/new"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#ea580c] px-4 py-2 text-xs font-bold text-white"
        >
          <Plus className="h-4 w-4" />
          <span>New Trip</span>
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#ea580c]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Declared Trips (Find Matches)</h2>
            {trips.map((t) => (
              <div key={t._id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm text-slate-900">
                    {t.origin.city} → {t.destination.city}
                  </p>
                  <p className="text-xs text-slate-500">
                    {t.travelDate} · {t.departureTime} · Max {t.maxPackageCapacity} pkg
                  </p>
                </div>
                <Link
                  href={`/partner/trips/${t._id}/matches`}
                  className="inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-3.5 py-1.5 text-xs font-bold text-white shrink-0"
                >
                  <span>Match Orders</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
            {trips.length === 0 && (
              <p className="text-xs text-slate-400">Declare a trip first to discover compatible orders.</p>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Open Route Pools</h2>
            {pools
              .filter((p) => p.status === 'OPEN')
              .map((p) => (
                <div key={p._id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-sm text-slate-900">
                      {p.origin.city} → {p.destination.city}
                    </p>
                    <p className="text-xs text-slate-500">
                      {p.packageCount} pkg · Est. Earnings ₹{p.estimatedEarnings}
                    </p>
                  </div>
                  <Link
                    href={`/partner/route-pools/${p._id}`}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3.5 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 shrink-0"
                  >
                    <span>View Pool</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            {pools.filter((p) => p.status === 'OPEN').length === 0 && (
              <p className="text-xs text-slate-400">No OPEN pools awaiting acceptance.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
