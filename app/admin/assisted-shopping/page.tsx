'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ClipboardList, Store, Wallet, Sparkles } from 'lucide-react';

export default function AdminAssistedShoppingPage() {
  const [requests, setRequests] = useState<any[]>([]);
  const [candidates, setCandidates] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [advances, setAdvances] = useState<any[]>([]);
  const [todayBudget, setTodayBudget] = useState(0);

  const loadAll = useCallback(async () => {
    const [rRes, cRes, sRes, pRes] = await Promise.all([
      fetch('/api/admin/assisted-shopping', { cache: 'no-store' }),
      fetch('/api/admin/missing-products', { cache: 'no-store' }),
      fetch('/api/shop-suggestions', { cache: 'no-store' }),
      fetch('/api/admin/purchase-funding', { cache: 'no-store' }),
    ]);
    if (rRes.ok) setRequests((await rRes.json()).requests || []);
    if (cRes.ok) setCandidates((await cRes.json()).candidates || []);
    if (sRes.ok) setSuggestions((await sRes.json()).suggestions || []);
    if (pRes.ok) {
      const pd = await pRes.json();
      setAdvances(pd.advances || []);
      setTodayBudget(pd.todayAuthorizedPaise || 0);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <div className="space-y-6 p-4 sm:p-6" data-testid="admin-assisted-shopping-page">
      <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
        <Sparkles className="h-6 w-6 text-[#F97316]" />
        <span>Assisted Shopping, Sourcing &amp; Purchase Funding</span>
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-2">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <ClipboardList className="h-4 w-4 text-[#14532D]" /> Customer Shopping Requests ({requests.length})
          </h2>
          {requests.map((r) => (
            <div key={r._id} className="rounded-lg border border-[#D1DDD3] p-2.5 flex justify-between">
              <span><strong>{r.requestCode}</strong> · {r.customerName} ({r.items?.length || 0} items)</span>
              <span className="font-bold text-[#14532D]">{r.status}</span>
            </div>
          ))}
          {requests.length === 0 && <p className="text-slate-500">No assisted shopping requests yet.</p>}
        </div>

        <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-2">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <Store className="h-4 w-4 text-[#14532D]" /> Missing-Product Candidates ({candidates.length})
          </h2>
          {candidates.map((c) => (
            <div key={c.candidateId} className="rounded-lg border border-[#D1DDD3] p-2.5 flex items-center justify-between gap-2">
              <div>
                <strong>{c.proposedNameEn}</strong> · {c.categoryId} (Demand: {c.demandCount})
              </div>
              <button
                type="button"
                onClick={async () => {
                  await fetch('/api/admin/missing-products', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ candidateId: c.candidateId, action: 'PROMOTE' }),
                  });
                  await loadAll();
                }}
                className="rounded-full bg-[#14532D] px-3 py-1 font-bold text-white"
              >
                Promote to Master
              </button>
            </div>
          ))}
          {candidates.length === 0 && <p className="text-slate-500">No pending missing-product candidates.</p>}
        </div>

        <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-2">
          <h2 className="text-sm font-extrabold text-slate-900">Customer Shop Suggestions ({suggestions.length})</h2>
          {suggestions.map((s) => (
            <div key={s.suggestionId} className="rounded-lg border border-[#D1DDD3] p-2.5 flex justify-between">
              <span><strong>{s.shopName}</strong> ({s.locality})</span>
              <span className="font-bold text-amber-700">Demand: {s.demandCount}</span>
            </div>
          ))}
          {suggestions.length === 0 && <p className="text-slate-500">No shop suggestions yet.</p>}
        </div>

        <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-2">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <Wallet className="h-4 w-4 text-[#14532D]" /> Purchase Funding &amp; Reconciliation (Today: ₹{Math.round(todayBudget / 100)})
          </h2>
          {advances.map((a) => (
            <div key={a.advanceId} className="rounded-lg border border-[#D1DDD3] p-2.5 flex justify-between">
              <span><strong>{a.advanceId}</strong> · Task {a.taskId}</span>
              <span className="font-bold text-[#14532D]">₹{Math.round(a.authorizedAmountPaise / 100)} ({a.reimbursementStatus})</span>
            </div>
          ))}
          {advances.length === 0 && <p className="text-slate-500">No purchase advances recorded yet.</p>}
        </div>
      </div>
    </div>
  );
}
