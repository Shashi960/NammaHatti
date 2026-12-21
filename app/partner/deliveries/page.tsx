'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Truck, ArrowRight, Loader2 } from 'lucide-react';
import { PartnerPendingGate } from '@/components/partner/PartnerPendingGate';

export default function PartnerActiveDeliveriesPage() {
  const { user } = useAuth();
  const [pools, setPools] = useState<any[]>([]);
  const [dashMeta, setDashMeta] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    fetch('/api/partner/dashboard')
      .then((r) => r.json())
      .then((d) => {
        setDashMeta(d);
        if (d.routePools) {
          setPools(d.routePools.filter((p: any) => ['ACCEPTED', 'IN_PROGRESS'].includes(p.status)));
        }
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
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <Truck className="h-6 w-6 text-[#ea580c]" />
          <span>Active Deliveries</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Pick up packages from shop stops and confirm customer delivery via 6-digit OTP.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#ea580c]" />
        </div>
      ) : (
        <div className="space-y-3">
          {pools.map((pool) => (
            <div key={pool._id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-slate-900">
                    {pool.origin.city} → {pool.destination.city}
                  </span>
                  <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0f766e]">
                    {pool.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pool {pool.poolCode} · {pool.packageCount} packages · Est. Earnings ₹{pool.estimatedEarnings}
                </p>
              </div>
              <Link
                href={`/partner/route-pools/${pool._id}`}
                className="inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white"
              >
                <span>Pickup & Delivery Checklist</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
          {pools.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-400">
              No active deliveries in progress.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
