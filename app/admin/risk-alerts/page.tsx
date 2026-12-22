'use client';

import React, { useEffect, useState } from 'react';
import { ShieldAlert, Loader2, RefreshCw } from 'lucide-react';

export default function AdminRiskAlertsPage() {
  const [data, setData] = useState<any>(null);
  const [statusFilter, setStatusFilter] = useState('OPEN');
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');

  const loadAlerts = async (scan = false) => {
    if (scan) setScanning(true);
    else setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/risk-alerts?status=${encodeURIComponent(statusFilter)}${scan ? '&scan=true' : ''}`
      );
      const json = await res.json();
      if (res.ok) setData(json);
    } finally {
      setLoading(false);
      setScanning(false);
    }
  };

  useEffect(() => {
    loadAlerts(false);
  }, [statusFilter]);

  const handleUpdate = async (alertId: string, status: 'ACKNOWLEDGED' | 'RESOLVED' | 'DISMISSED') => {
    setMsg('');
    const res = await fetch('/api/admin/risk-alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alertId,
        status,
        reviewNote: notes[alertId] || `Reviewed and marked ${status.toLowerCase()} by admin`,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setMsg(`Alert ${json.alert?.alertCode} updated to ${status}.`);
      await loadAlerts(false);
    } else {
      setMsg(json.error || 'Failed to update alert');
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="h-6 w-6 text-amber-600" />
            <span>Operational Risk & Financial Anomaly Alerts</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Informational review signals only — alerts never automatically suspend accounts, confiscate balances, or accuse users without human admin review.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold"
          >
            <option value="OPEN">Open</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="RESOLVED">Resolved</option>
            <option value="DISMISSED">Dismissed</option>
            <option value="ALL">All</option>
          </select>
          <button
            type="button"
            disabled={scanning}
            onClick={() => loadAlerts(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Scanning...' : 'Run Risk Scan'}</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}

      {data?.summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
            <p className="text-[10px] font-bold uppercase text-rose-800">High Severity Open</p>
            <p className="text-2xl font-black text-rose-950 mt-1">{data.summary.highSeverityOpen}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
            <p className="text-[10px] font-bold uppercase text-amber-800">Total Open</p>
            <p className="text-2xl font-black text-amber-950 mt-1">{data.summary.open}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-[10px] font-bold uppercase text-slate-400">Acknowledged</p>
            <p className="text-2xl font-black text-slate-900 mt-1">{data.summary.acknowledged}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
            <p className="text-[10px] font-bold uppercase text-emerald-800">Resolved</p>
            <p className="text-2xl font-black text-emerald-950 mt-1">{data.summary.resolved}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-amber-600" />
        </div>
      ) : (
        <div className="space-y-3">
          {(data?.alerts || []).map((a: any) => (
            <div
              key={a._id}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-xs space-y-2 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      a.severity === 'HIGH'
                        ? 'bg-rose-100 text-rose-800'
                        : a.severity === 'MEDIUM'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {a.severity}
                  </span>
                  <span className="font-mono font-bold text-slate-800">{a.alertCode}</span>
                  <span className="font-bold text-slate-900">{a.title}</span>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-700">
                  {a.status} · {a.category}
                </span>
              </div>
              <p className="text-slate-600">{a.description}</p>
              {['OPEN', 'ACKNOWLEDGED'].includes(a.status) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Admin review note (min 5 chars)"
                    value={notes[a._id] || ''}
                    onChange={(e) => setNotes({ ...notes, [a._id]: e.target.value })}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px]"
                  />
                  {a.status === 'OPEN' && (
                    <button
                      type="button"
                      onClick={() => handleUpdate(a._id, 'ACKNOWLEDGED')}
                      className="rounded bg-amber-600 px-2.5 py-1 font-bold text-white"
                    >
                      Acknowledge
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleUpdate(a._id, 'RESOLVED')}
                    className="rounded bg-emerald-600 px-2.5 py-1 font-bold text-white"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdate(a._id, 'DISMISSED')}
                    className="rounded bg-slate-500 px-2.5 py-1 font-bold text-white"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          ))}
          {(!data?.alerts || data.alerts.length === 0) && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
              No risk alerts match the selected filter.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
