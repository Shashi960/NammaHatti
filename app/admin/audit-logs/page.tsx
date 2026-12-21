'use client';

import React, { useEffect, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/admin/logs')
      .then((r) => r.json())
      .then((d) => {
        if (d.logs) setLogs(d.logs);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <FileText className="h-6 w-6 text-[#0f766e]" />
          <span>Append-Only Admin Audit Logs</span>
        </h1>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" /></div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
          {logs.map((l) => (
            <div key={l._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-bold text-slate-900">{l.action} · {l.targetType} ({l.targetId})</p>
                <p className="text-slate-500">By {l.adminEmail}</p>
              </div>
              <span className="text-[11px] text-slate-400">
                {l.createdAt ? new Date(l.createdAt).toLocaleString() : ''}
              </span>
            </div>
          ))}
          {logs.length === 0 && <div className="p-8 text-center text-xs text-slate-400">No audit logs recorded yet.</div>}
        </div>
      )}
    </div>
  );
}
