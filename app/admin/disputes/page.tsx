'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';

export default function AdminDisputesPage() {
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const loadReports = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/reports');
      const data = await res.json();
      if (data.reports) setReports(data.reports);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReports();
  }, []);

  const resolve = async (reportId: string, status: 'INVESTIGATING' | 'RESOLVED' | 'DISMISSED') => {
    const res = await fetch('/api/admin/reports', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reportId, status, resolutionNote: `Marked ${status} by admin` }),
    });
    if (res.ok) {
      setMsg(`Report marked ${status}.`);
      await loadReports();
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <AlertTriangle className="h-6 w-6 text-amber-600" />
          <span>Disputes & Problem Reports</span>
        </h1>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{msg}</div>
      )}

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" /></div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
          {reports.map((r) => (
            <div key={r._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-slate-900">{r.reportNumber} · {r.category} ({r.status})</p>
                  {r.shopName && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                      Shop: {r.shopName}
                    </span>
                  )}
                </div>
                <p className="text-slate-600 mt-0.5">{r.description}</p>
                <p className="text-slate-400 mt-0.5">Reported by {r.reporterName} ({r.reporterRole})</p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                {r.status !== 'INVESTIGATING' && (
                  <button
                    type="button"
                    onClick={() => resolve(r._id, 'INVESTIGATING')}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    Investigate
                  </button>
                )}
                {r.status !== 'RESOLVED' && (
                  <button
                    type="button"
                    onClick={() => resolve(r._id, 'RESOLVED')}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                  >
                    Resolve
                  </button>
                )}
                {r.status !== 'DISMISSED' && (
                  <button
                    type="button"
                    onClick={() => resolve(r._id, 'DISMISSED')}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          ))}
          {reports.length === 0 && <div className="p-8 text-center text-xs text-slate-400">No reports submitted.</div>}
        </div>
      )}
    </div>
  );
}
