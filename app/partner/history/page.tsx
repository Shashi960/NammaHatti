'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { History, ArrowRight, Loader2 } from 'lucide-react';

export default function PartnerHistoryPage() {
  const { user } = useAuth();
  const [pools, setPools] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    fetch('/api/partner/dashboard')
      .then((r) => r.json())
      .then((d) => {
        if (d.routePools) {
          setPools(d.routePools.filter((p: any) => ['COMPLETED', 'CANCELLED'].includes(p.status)));
        }
      })
      .finally(() => setLoading(false));
  }, [user]);

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <History className="h-6 w-6 text-[#ea580c]" />
          <span>Delivery History</span>
        </h1>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#ea580c]" />
        </div>
      ) : (
        <div className="space-y-3">
          {pools.map((pool) => (
            <div key={pool._id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex items-center justify-between">
              <div>
                <p className="font-bold text-sm text-slate-900">
                  {pool.origin.city} → {pool.destination.city} ({pool.poolCode})
                </p>
                <p className="text-xs text-slate-500">
                  Status: {pool.status} · {pool.packageCount} pkg · ₹{pool.estimatedEarnings}
                </p>
              </div>
              <Link href={`/partner/route-pools/${pool._id}`} className="text-xs font-bold text-[#0f766e] hover:underline flex items-center gap-1">
                <span>View</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
          {pools.length === 0 && (
            <p className="text-xs text-slate-400">No completed deliveries yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
