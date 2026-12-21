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
                <p className="font-bold text-slate-900">{r.reportNumber} · {r.category} ({r.status})</p>
                <p className="text-slate-600 mt-0.5">{r.description}</p>
                <p className="text-slate-400 mt-0.5">Reported by {r.reporterName} ({r.reporterRole})</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => void resolve(r._id, 'RESOLVED')} className="rounded bg-emerald-600 px-3 py-1 font-bold text-white">Resolve</button>
                <button type="button" onClick={() => void resolve(r._id, 'DISMISSED')} className="rounded border border-slate-300 px-3 py-1 font-semibold text-slate-700">Dismiss</button>
              </div>
            </div>
          ))}
          {reports.length === 0 && <div className="p-8 text-center text-xs text-slate-400">No reports submitted.</div>}
        </div>
      )}
    </div>
  );
}
