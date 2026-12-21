'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { IndianRupee, Loader2 } from 'lucide-react';

export default function PartnerEarningsPage() {
  const { user } = useAuth();
  const [pools, setPools] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    fetch('/api/partner/dashboard')
      .then((r) => r.json())
      .then((d) => {
        if (d.routePools) setPools(d.routePools);
      })
      .finally(() => setLoading(false));
  }, [user]);

  const completedEarnings = pools
    .filter((p) => p.status === 'COMPLETED')
    .reduce((sum, p) => sum + (p.estimatedEarnings || 0), 0);
  const inProgressEarnings = pools
    .filter((p) => ['ACCEPTED', 'IN_PROGRESS'].includes(p.status))
    .reduce((sum, p) => sum + (p.estimatedEarnings || 0), 0);

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <IndianRupee className="h-6 w-6 text-[#ea580c]" />
          <span>Partner Earnings</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Transparent delivery share earned per completed route pool.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#ea580c]" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5">
              <p className="text-xs font-medium text-emerald-900">Confirmed Earnings</p>
              <p className="text-3xl font-black text-emerald-950 mt-1">₹{completedEarnings}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">In-Progress Estimated</p>
              <p className="text-3xl font-black text-slate-900 mt-1">₹{inProgressEarnings}</p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Pool Breakdown</h2>
            {pools.map((p) => (
              <div key={p._id} className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs">
                <span>
                  {p.poolCode} · {p.origin.city} → {p.destination.city} ({p.status})
                </span>
                <span className="font-bold text-slate-900">₹{p.estimatedEarnings}</span>
              </div>
            ))}
            {pools.length === 0 && <p className="text-xs text-slate-400">No earnings records yet.</p>}
          </div>
        </>
      )}
    </div>
  );
}
