'use client';

import React, { useEffect, useState } from 'react';
import { Route, Loader2 } from 'lucide-react';

export default function AdminRoutePoolsPage() {
  const [pools, setPools] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/traveller/route-pools')
      .then((r) => r.json())
      .then((d) => {
        if (d.routePools) setPools(d.routePools);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Route className="h-6 w-6 text-[#0f766e]" />
            <span>Route Pools</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">Monitor pooled deliveries and active traveller routes.</p>
        </div>
        <span className="text-xs font-bold text-slate-700">{pools.length} Pools</span>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" /></div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
          {pools.map((p) => (
            <div key={p._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-bold text-slate-900">{p.poolCode} · {p.origin?.city} → {p.destination?.city}</p>
                <p className="text-slate-500">Partner: {p.travellerName} · {p.packageCount} pkg · {p.totalWeightKg} kg</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-bold text-[#0f766e]">Est. ₹{p.estimatedEarnings}</span>
                <span className="rounded bg-slate-100 px-2.5 py-1 font-bold text-slate-700">{p.status}</span>
              </div>
            </div>
          ))}
          {pools.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-400">No route pools created yet.</div>
          )}
        </div>
      )}
    </div>
  );
}
