'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ClipboardList, Store, Wallet, Sparkles, Send } from 'lucide-react';

export default function AdminAssistedShoppingPage() {
  const [requests, setRequests] = useState<any[]>([]);
  const [candidates, setCandidates] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [merchants, setMerchants] = useState<any[]>([]);
  const [advances, setAdvances] = useState<any[]>([]);
  const [todayBudget, setTodayBudget] = useState(0);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Quick Quote Editor state
  const [quotingReq, setQuotingReq] = useState<any | null>(null);
  const [quotePrices, setQuotePrices] = useState<Record<string, number>>({});
  const [quoteMerchantName, setQuoteMerchantName] = useState('Local Market Store');

  // Unregistered Merchant creation
  const [umName, setUmName] = useState('');
  const [umCategory, setUmCategory] = useState('electrical');
  const [umLocality, setUmLocality] = useState('Honnavara');
  const [umPhone, setUmPhone] = useState('');

  // Purchase advance creation
  const [advTaskId, setAdvTaskId] = useState('');
  const [advRupees, setAdvRupees] = useState('300');

  const loadAll = useCallback(async () => {
    const [rRes, cRes, sRes, mRes, pRes] = await Promise.all([
      fetch('/api/admin/assisted-shopping', { cache: 'no-store' }),
      fetch('/api/admin/missing-products', { cache: 'no-store' }),
      fetch('/api/shop-suggestions', { cache: 'no-store' }),
      fetch('/api/admin/unregistered-merchants', { cache: 'no-store' }),
      fetch('/api/admin/purchase-funding', { cache: 'no-store' }),
    ]);
    if (rRes.ok) setRequests((await rRes.json()).requests || []);
    if (cRes.ok) setCandidates((await cRes.json()).candidates || []);
    if (sRes.ok) setSuggestions((await sRes.json()).suggestions || []);
    if (mRes.ok) setMerchants((await mRes.json()).merchants || []);
    if (pRes.ok) {
      const pd = await pRes.json();
      setAdvances(pd.advances || []);
      setTodayBudget(pd.todayAuthorizedPaise || 0);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const submitQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotingReq) return;
    setErr('');
    const items = (quotingReq.items || []).map((it: any) => ({
      itemId: it.itemId,
      status: 'AVAILABLE',
      unitPricePaise: Math.round((quotePrices[it.itemId] || 100) * 100),
      selectedMerchantType: 'UNREGISTERED_MERCHANT',
      selectedMerchantId: merchants[0]?.merchantRefId || 'UM-LOCAL',
      selectedMerchantName: quoteMerchantName,
    }));
    const res = await fetch(`/api/admin/assisted-shopping/${quotingReq._id}/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Quotation failed');
      return;
    }
    setMsg(`Issued quotation v${d.request?.quotationVersion} for ${quotingReq.requestCode}`);
    setQuotingReq(null);
    await loadAll();
  };

  return (
    <div className="space-y-6 p-4 sm:p-6" data-testid="admin-assisted-shopping-page">
      <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
        <Sparkles className="h-6 w-6 text-[#F97316]" />
        <span>Assisted Shopping, Sourcing &amp; Purchase Funding</span>
      </h1>
      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{err}</div>}
      {msg && <div className="rounded-xl border border-[#A3B8A5] bg-emerald-50 p-3 text-xs text-[#14532D]">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-2">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <ClipboardList className="h-4 w-4 text-[#14532D]" /> Customer Shopping Requests ({requests.length})
          </h2>
          {requests.map((r) => (
            <div key={r._id} className="rounded-lg border border-[#D1DDD3] p-2.5 flex items-center justify-between gap-2">
              <span><strong>{r.requestCode}</strong> · {r.customerName} ({r.items?.length || 0} items) · <span className="font-bold text-[#14532D]">{r.status}</span></span>
              {['SUBMITTED', 'UNDER_REVIEW', 'SOURCING', 'QUOTED'].includes(r.status) && (
                <button
                  type="button"
                  onClick={() => {
                    setQuotingReq(r);
                    const p: Record<string, number> = {};
                    (r.items || []).forEach((it: any) => { p[it.itemId] = 100; });
                    setQuotePrices(p);
                  }}
                  className="rounded-full bg-[#14532D] px-3 py-1 font-bold text-white"
                >
                  Quote
                </button>
              )}
            </div>
          ))}
          {quotingReq && (
            <form onSubmit={submitQuotation} className="rounded-xl border border-[#14532D] bg-emerald-50/40 p-3 space-y-2">
              <div className="font-bold text-[#14532D]">Quoting {quotingReq.requestCode}</div>
              <input
                value={quoteMerchantName}
                onChange={(e) => setQuoteMerchantName(e.target.value)}
                placeholder="Selected Merchant Name"
                className="w-full rounded border border-[#A3B8A5] px-2 py-1"
              />
              {(quotingReq.items || []).map((it: any) => (
                <div key={it.itemId} className="flex items-center justify-between gap-2">
                  <span>{it.productName} × {it.quantity}</span>
                  <input
                    type="number"
                    min={1}
                    value={quotePrices[it.itemId] || 100}
                    onChange={(e) => setQuotePrices((p) => ({ ...p, [it.itemId]: Number(e.target.value) || 1 }))}
                    className="w-24 rounded border border-[#A3B8A5] px-2 py-1"
                  />
                </div>
              ))}
              <div className="flex gap-2">
                <button type="submit" className="inline-flex items-center gap-1 rounded-full bg-[#14532D] px-3 py-1 font-bold text-white">
                  <Send className="h-3 w-3" /> Send Quote
                </button>
                <button type="button" onClick={() => setQuotingReq(null)} className="rounded-full border border-[#A3B8A5] px-3 py-1">Cancel</button>
              </div>
            </form>
          )}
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

        <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900">Unregistered Merchants ({merchants.length}) &amp; Shop Suggestions ({suggestions.length})</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await fetch('/api/admin/unregistered-merchants', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ shopName: umName, category: umCategory, locality: umLocality, contactPhone: umPhone }),
              });
              if (res.ok) {
                setUmName('');
                setUmPhone('');
                await loadAll();
              }
            }}
            className="grid grid-cols-2 gap-2"
          >
            <input required placeholder="Unregistered Shop Name" value={umName} onChange={(e) => setUmName(e.target.value)} className="rounded border border-[#A3B8A5] px-2 py-1" />
            <input required placeholder="Category" value={umCategory} onChange={(e) => setUmCategory(e.target.value)} className="rounded border border-[#A3B8A5] px-2 py-1" />
            <input required placeholder="Locality" value={umLocality} onChange={(e) => setUmLocality(e.target.value)} className="rounded border border-[#A3B8A5] px-2 py-1" />
            <input placeholder="Public Contact Phone" value={umPhone} onChange={(e) => setUmPhone(e.target.value)} className="rounded border border-[#A3B8A5] px-2 py-1" />
            <button type="submit" className="col-span-2 rounded-full bg-[#14532D] px-3 py-1 font-bold text-white">Add Unregistered Merchant Reference</button>
          </form>
          {suggestions.map((s) => (
            <div key={s.suggestionId} className="rounded-lg border border-[#D1DDD3] p-2.5 flex justify-between">
              <span><strong>{s.shopName}</strong> ({s.locality})</span>
              <span className="font-bold text-amber-700">Demand: {s.demandCount}</span>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-[#A3B8A5] bg-white p-4 space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <Wallet className="h-4 w-4 text-[#14532D]" /> Purchase Funding &amp; Reconciliation (Today: ₹{Math.round(todayBudget / 100)})
          </h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErr('');
              const res = await fetch('/api/admin/purchase-funding', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'AUTHORIZE_ADVANCE',
                  taskId: advTaskId,
                  authorizedAmountPaise: Math.round(Number(advRupees) * 100),
                }),
              });
              const d = await res.json();
              if (!res.ok) setErr(d.error || 'Advance failed');
              else {
                setAdvTaskId('');
                await loadAll();
              }
            }}
            className="flex flex-wrap gap-2"
          >
            <input required placeholder="Task ID (ATSK-...)" value={advTaskId} onChange={(e) => setAdvTaskId(e.target.value)} className="flex-1 rounded border border-[#A3B8A5] px-2 py-1" />
            <input required type="number" min={1} placeholder="₹ Amount" value={advRupees} onChange={(e) => setAdvRupees(e.target.value)} className="w-24 rounded border border-[#A3B8A5] px-2 py-1" />
            <button type="submit" className="rounded-full bg-[#14532D] px-3 py-1 font-bold text-white">Authorize Advance</button>
          </form>
          {advances.map((a) => (
            <div key={a.advanceId} className="rounded-lg border border-[#D1DDD3] p-2.5 flex items-center justify-between gap-2">
              <span><strong>{a.advanceId}</strong> · {a.taskId} · ₹{Math.round(a.authorizedAmountPaise / 100)} ({a.reimbursementStatus})</span>
              {a.reimbursementStatus === 'ADVANCED' && (
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/admin/purchase-funding', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'CANCEL_ADVANCE', advanceId: a.advanceId }),
                    });
                    await loadAll();
                  }}
                  className="rounded-full border border-rose-300 px-2.5 py-0.5 text-rose-700 font-semibold"
                >
                  Cancel
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
