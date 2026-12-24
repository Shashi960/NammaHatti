'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Package, MapPin, CheckCircle2, Receipt } from 'lucide-react';

export default function PartnerAssistedTasksPage() {
  const [availableTasks, setAvailableTasks] = useState<any[]>([]);
  const [myTasks, setMyTasks] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadTasks = useCallback(async () => {
    const res = await fetch('/api/partner/assisted-tasks', { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      setAvailableTasks(d.availableTasks || []);
      setMyTasks(d.myTasks || []);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const acceptTask = async (taskId: string) => {
    setErr('');
    const res = await fetch('/api/partner/assisted-tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Could not accept task');
      return;
    }
    setMsg(`Accepted assisted task ${taskId}`);
    await loadTasks();
  };

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 space-y-6" data-testid="partner-assisted-page">
      <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
        <Package className="h-5 w-5 text-[#14532D]" />
        <span>Assisted Shopping Tasks (ಸಹಾಯದ ಖರೀದಿ ಕೆಲಸಗಳು)</span>
      </h1>
      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{err}</div>}
      {msg && <div className="rounded-xl border border-[#A3B8A5] bg-emerald-50 p-3 text-xs text-[#14532D]">{msg}</div>}

      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-800">Available Assisted Tasks ({availableTasks.length})</h2>
        {availableTasks.map((t) => (
          <div key={t.taskId} className="rounded-2xl border border-[#A3B8A5] bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <strong className="text-slate-900">{t.taskId} · {t.shopStops?.length || 0} shop(s)</strong>
              <div className="text-slate-500 mt-0.5 flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> Destination: {t.destinationLocality} · Deadline: {t.deadlineMinutes} mins
              </div>
              <div className="font-bold text-[#14532D] mt-1">
                Expected Earnings: ₹{Math.round((t.partnerCompensationPaise || 0) / 100)} · Funding: {t.fundingArrangement}
              </div>
            </div>
            <button type="button" onClick={() => void acceptTask(t.taskId)} className="rounded-full bg-[#14532D] px-4 py-2 font-bold text-white">
              Take Assisted Task
            </button>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-800">My Active Assisted Checklists ({myTasks.length})</h2>
        {myTasks.map((t) => (
          <div key={t.taskId} className="rounded-2xl border border-[#14532D] bg-white p-4 space-y-3 text-xs">
            <div className="flex justify-between font-bold">
              <span>{t.taskId} ({t.status})</span>
              <span>{t.destinationLocality}</span>
            </div>
            {(t.shopStops || []).map((s: any) => (
              <div key={s.stopId} className="rounded-xl border border-[#D1DDD3] p-3 space-y-1">
                <div className="flex justify-between font-bold text-slate-900">
                  <span>{s.merchantName} ({s.merchantType})</span>
                  <span>{s.status}</span>
                </div>
                {(s.items || []).map((it: any) => (
                  <div key={it.itemId} className="text-slate-600">
                    • {it.productName} × {it.quantity} (Approved: ₹{Math.round((it.approvedTotalPaise || 0) / 100)})
                  </div>
                ))}
                {s.status === 'PENDING' && (
                  <div className="pt-1 flex items-center gap-2 text-[11px] text-slate-500">
                    {s.merchantType === 'UNREGISTERED_MERCHANT' ? <Receipt className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    <span>{s.merchantType === 'UNREGISTERED_MERCHANT' ? 'Receipt upload + spend required' : 'Registered Shop Pickup PIN required'}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
