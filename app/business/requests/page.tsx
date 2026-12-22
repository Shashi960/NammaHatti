'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, Send, ShieldAlert, Flag } from 'lucide-react';
import { useBusinessStore } from '@/context/BusinessStoreContext';

export default function BusinessProductRequestsPage() {
  const { selectedStore, selectedStoreId } = useBusinessStore();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [draftOffers, setDraftOffers] = useState<Record<string, { price: string; qty: string; prep: string; note: string }>>({});

  const loadRequests = async () => {
    if (!selectedStoreId) return;
    try {
      setLoading(true);
      const res = await fetch(`/api/product-requests?storeId=${encodeURIComponent(selectedStoreId)}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setRequests(data.requests || []);
        setVerificationRequired(Boolean(data.verificationRequired));
      } else {
        setErr(data.error || 'Failed to load requests');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStoreId]);

  const handleRespond = async (requestId: string) => {
    setErr('');
    setMsg('');
    const draft = draftOffers[requestId] || { price: '', qty: '1', prep: '30', note: '' };
    const res = await fetch(`/api/product-requests/${requestId}/offers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeId: selectedStoreId,
        availability: 'IN_STOCK',
        confirmedPriceRupees: Number(draft.price),
        availableQuantity: Math.max(1, Number(draft.qty) || 1),
        prepTimeMinutes: Math.max(5, Number(draft.prep) || 30),
        note: draft.note || '',
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(json.error || 'Could not send offer.');
    } else {
      setMsg('Offer sent to the customer cleanly.');
      await loadRequests();
    }
  };

  const handleReport = async (requestId: string) => {
    const reason = window.prompt('Describe why this request should be reviewed (min 10 chars):');
    if (!reason || reason.trim().length < 10) return;
    const res = await fetch(`/api/product-requests/${requestId}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    if (res.ok) setMsg('Request reported to platform admins.');
  };

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900">Customer Product Requests</h1>
        <p className="text-xs text-slate-500 mt-1">
          Respond with availability, confirmed price, and preparation time for store{' '}
          <strong>{selectedStore?.businessName || 'selected store'}</strong>. Customer phone numbers and exact addresses are hidden.
        </p>
      </div>

      {verificationRequired && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>Only verified active stores can view and respond to customer product requests.</span>
        </div>
      )}

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{err}</div>}

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" /></div>
      ) : requests.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
          No open product requests available right now.
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((r) => {
            const myOffer = (r.offers || [])[0];
            const draft = draftOffers[r._id] || {
              price: myOffer ? String(myOffer.confirmedPriceRupees) : '',
              qty: myOffer ? String(myOffer.availableQuantity) : String(r.requiredQuantity || 1),
              prep: myOffer ? String(myOffer.prepTimeMinutes) : '30',
              note: myOffer ? myOffer.note || '' : '',
            };
            return (
              <div key={r._id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      {r.productName} ({r.requiredQuantity} {r.unit})
                    </h2>
                    <p className="text-slate-600 mt-0.5">
                      {r.category} {r.brand ? `· ${r.brand}` : ''} · Area: <strong>{r.customerLocality}</strong>
                    </p>
                    {r.description && <p className="text-slate-500 mt-1">{r.description}</p>}
                  </div>
                  <button type="button" onClick={() => void handleReport(r._id)} className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-700">
                    <Flag className="h-3.5 w-3.5" /> Report
                  </button>
                </div>

                {myOffer && (
                  <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 font-semibold text-emerald-800">
                    Your current offer: ₹{myOffer.confirmedPriceRupees.toFixed(2)} · Qty {myOffer.availableQuantity} ({myOffer.status})
                  </p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end pt-2 border-t border-slate-100">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Price (₹)</label>
                    <input type="number" min={1} step="0.01" value={draft.price} onChange={(e) => setDraftOffers((p) => ({ ...p, [r._id]: { ...draft, price: e.target.value } }))} className="w-full rounded border border-slate-300 p-1.5" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Avail. Qty</label>
                    <input type="number" min={1} value={draft.qty} onChange={(e) => setDraftOffers((p) => ({ ...p, [r._id]: { ...draft, qty: e.target.value } }))} className="w-full rounded border border-slate-300 p-1.5" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Prep (min)</label>
                    <input type="number" min={5} value={draft.prep} onChange={(e) => setDraftOffers((p) => ({ ...p, [r._id]: { ...draft, prep: e.target.value } }))} className="w-full rounded border border-slate-300 p-1.5" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Note</label>
                    <input type="text" value={draft.note} onChange={(e) => setDraftOffers((p) => ({ ...p, [r._id]: { ...draft, note: e.target.value } }))} placeholder="Fresh stock" className="w-full rounded border border-slate-300 p-1.5" />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRespond(r._id)}
                    className="inline-flex items-center justify-center gap-1 rounded-full bg-[#0f766e] px-3 py-2 font-bold text-white hover:bg-teal-800"
                  >
                    <Send className="h-3.5 w-3.5" /> {myOffer ? 'Update Offer' : 'Send Offer'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
