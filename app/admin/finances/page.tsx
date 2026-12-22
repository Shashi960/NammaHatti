'use client';

import React, { useEffect, useState } from 'react';
import {
  IndianRupee,
  Download,
  Loader2,
  Banknote,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

function fmt(paise: number | undefined | null) {
  return `₹${(((paise || 0) / 100)).toFixed(2)}`;
}

export default function AdminFinancesPage() {
  const [fin, setFin] = useState<any>(null);
  const [cod, setCod] = useState<any>(null);
  const [tab, setTab] = useState<'SETTLEMENTS' | 'COD' | 'LEDGER'>('SETTLEMENTS');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Create settlement form state
  const [selectedRecipientKey, setSelectedRecipientKey] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [paymentMode, setPaymentMode] = useState('MANUAL_BANK_TRANSFER');
  const [auditReason, setAuditReason] = useState('');
  const [creating, setCreating] = useState(false);

  // Per-row action ref input
  const [extRefs, setExtRefs] = useState<Record<string, string>>({});
  const [actionNotes, setActionNotes] = useState<Record<string, string>>({});

  const loadAll = async () => {
    setLoading(true);
    setErr('');
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const [fRes, cRes] = await Promise.all([
        fetch(`/api/admin/finances?${qs.toString()}`),
        fetch('/api/admin/cod'),
      ]);
      const [fJson, cJson] = await Promise.all([fRes.json(), cRes.json()]);
      if (fRes.ok) {
        setFin(fJson);
        if (!selectedRecipientKey && fJson.payableRecipients?.length > 0) {
          const first = fJson.payableRecipients[0];
          setSelectedRecipientKey(`${first.recipientType}:${first.recipientId}`);
          setAmountRupees((first.eligiblePaise / 100).toFixed(2));
        }
      } else {
        setErr(fJson.error || 'Failed to load financial overview');
      }
      if (cRes.ok) setCod(cJson);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [fromDate, toDate]);

  const handleCreateSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const [recipientType, recipientId] = selectedRecipientKey.split(':');
    if (!recipientType || !recipientId) {
      setErr('Choose a payable shop or partner recipient');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/admin/settlements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientType,
          recipientId,
          amountRupees: Number(amountRupees),
          paymentMode,
          auditReason: auditReason || 'Scheduled manual pilot settlement batch',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || 'Failed to create settlement');
      } else {
        setMsg(`Settlement ${json.settlement?.settlementRef} created in PENDING_SETTLEMENT.`);
        setAuditReason('');
        await loadAll();
      }
    } finally {
      setCreating(false);
    }
  };

  const handleSettlementAction = async (id: string, action: string) => {
    setMsg('');
    setErr('');
    const res = await fetch(`/api/admin/settlements/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        externalReference: extRefs[id] || '',
        reason: actionNotes[id] || `Admin executed ${action} during finance review`,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErr(json.error || `Action ${action} failed`);
    } else {
      setMsg(`Settlement ${json.settlement?.settlementRef} updated to ${json.settlement?.status}.`);
      await loadAll();
    }
  };

  const handleCodAction = async (codRecordId: string, action: string) => {
    setMsg('');
    setErr('');
    const res = await fetch('/api/admin/cod', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        codRecordId,
        action,
        note: actionNotes[codRecordId] || `Admin COD review: ${action}`,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErr(json.error || 'COD update failed');
    } else {
      setMsg(`COD record updated to ${json.record?.status}.`);
      await loadAll();
    }
  };

  const s = fin?.summary;
  const exportUrl = `/api/admin/finances/export?${new URLSearchParams({
    ...(fromDate ? { from: fromDate } : {}),
    ...(toDate ? { to: toDate } : {}),
  }).toString()}`;

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <IndianRupee className="h-6 w-6 text-emerald-600" />
            <span>Platform Financial Ledger, COD & Manual Settlements</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Append-only balanced accounting. Payouts are manual admin settlement records (no live automatic bank transfers or stored-value wallets).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <a
            href={exportUrl}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 font-bold text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Ledger CSV</span>
          </a>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      {loading && !fin ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        </div>
      ) : fin ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[10px] font-bold uppercase text-slate-400">GMV (Non-Cancelled)</p>
              <p className="text-xl font-black text-slate-900 mt-1">{fmt(s?.gmvPaise)}</p>
              <p className="text-[11px] text-slate-500">Delivery Fees: {fmt(s?.deliveryFeesCollectedPaise)}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <p className="text-[10px] font-bold uppercase text-emerald-900">Platform Revenue</p>
              <p className="text-xl font-black text-emerald-950 mt-1">{fmt(s?.platformRevenuePaise)}</p>
              <p className="text-[11px] text-rose-700">Promo Subsidies: {fmt(s?.promoSubsidyPaise)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[10px] font-bold uppercase text-slate-400">Payables Remaining</p>
              <p className="text-lg font-black text-slate-900 mt-1">
                Shops: {fmt(s?.shopPayablesPaise)}
              </p>
              <p className="text-[11px] text-slate-600">
                Partners: {fmt(s?.partnerPayablesPaise)} (Tips: {fmt(s?.partnerTipsPayablePaise)})
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <p className="text-[10px] font-bold uppercase text-amber-900">Pending COD Held</p>
              <p className="text-xl font-black text-amber-950 mt-1">{fmt(s?.pendingCodHeldPaise)}</p>
              <p className="text-[11px] text-amber-800">
                Discrepancies: {s?.codDiscrepanciesCount || 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[10px] font-bold uppercase text-slate-400">Settled & Refunds</p>
              <p className="text-xl font-black text-slate-900 mt-1">{fmt(s?.completedSettlementsPaise)}</p>
              <p className="text-[11px] text-rose-600">
                Refund Obligation: {fmt(s?.refundObligationsPaise)}
              </p>
            </div>
          </div>

          {/* Section Switcher */}
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 text-xs font-bold">
            <button
              type="button"
              onClick={() => setTab('SETTLEMENTS')}
              className={`rounded-full px-4 py-1.5 ${
                tab === 'SETTLEMENTS'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Manual Settlements ({fin.settlements?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setTab('COD')}
              className={`rounded-full px-4 py-1.5 ${
                tab === 'COD'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              COD Reconciliation ({cod?.records?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setTab('LEDGER')}
              className={`rounded-full px-4 py-1.5 ${
                tab === 'LEDGER'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Append-Only Ledger ({fin.recentLedger?.length || 0})
            </button>
          </div>

          {tab === 'SETTLEMENTS' && (
            <div className="space-y-4">
              {/* Create settlement */}
              <form
                onSubmit={handleCreateSettlement}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs shadow-sm"
              >
                <h2 className="text-sm font-bold text-slate-900">Create Manual Settlement Batch</h2>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <select
                    value={selectedRecipientKey}
                    onChange={(e) => {
                      setSelectedRecipientKey(e.target.value);
                      const rec = (fin.payableRecipients || []).find(
                        (r: any) => `${r.recipientType}:${r.recipientId}` === e.target.value
                      );
                      if (rec) setAmountRupees((rec.eligiblePaise / 100).toFixed(2));
                    }}
                    className="rounded-lg border border-slate-300 p-2"
                  >
                    <option value="">Select eligible recipient...</option>
                    {(fin.payableRecipients || []).map((r: any) => (
                      <option
                        key={`${r.recipientType}:${r.recipientId}`}
                        value={`${r.recipientType}:${r.recipientId}`}
                      >
                        [{r.recipientType}] {r.recipientName} — Eligible {fmt(r.eligiblePaise)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    value={amountRupees}
                    onChange={(e) => setAmountRupees(e.target.value)}
                    placeholder="Amount (₹)"
                    className="rounded-lg border border-slate-300 p-2"
                  />
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value)}
                    className="rounded-lg border border-slate-300 p-2"
                  >
                    <option value="MANUAL_BANK_TRANSFER">Manual Bank Transfer</option>
                    <option value="MANUAL_UPI_RECORD">Manual UPI Record</option>
                    <option value="CASH_ADJUSTMENT">Cash Adjustment</option>
                    <option value="OTHER">Other</option>
                  </select>
                  <input
                    type="text"
                    value={auditReason}
                    onChange={(e) => setAuditReason(e.target.value)}
                    placeholder="Audit reason (min 5 chars)"
                    className="rounded-lg border border-slate-300 p-2"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creating || !selectedRecipientKey}
                  className="rounded-full bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Pending Settlement'}
                </button>
              </form>

              {/* Settlement list */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
                <h2 className="text-sm font-bold text-slate-900">Settlement Queue & History</h2>
                {fin.settlements?.length === 0 ? (
                  <p className="text-xs text-slate-400">No settlement records found.</p>
                ) : (
                  <div className="space-y-3">
                    {fin.settlements.map((st: any) => (
                      <div
                        key={st._id}
                        className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-slate-900">{st.settlementRef}</span>
                            <span className="ml-2 font-semibold text-slate-700">
                              [{st.recipientType}] {st.recipientName}
                            </span>
                            <span className="ml-2 font-black text-emerald-700">{fmt(st.amountPaise)}</span>
                          </div>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-800">
                            {st.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Reason: {st.auditReason} {st.externalReference ? `· Manual Ref: ${st.externalReference}` : ''}
                        </p>
                        {['PENDING_SETTLEMENT', 'UNDER_REVIEW', 'APPROVED', 'PAID'].includes(st.status) && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {st.status === 'APPROVED' && (
                              <input
                                type="text"
                                placeholder="Manual Bank/UPI Ref *"
                                value={extRefs[st._id] || ''}
                                onChange={(e) => setExtRefs({ ...extRefs, [st._id]: e.target.value })}
                                className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                              />
                            )}
                            <input
                              type="text"
                              placeholder="Audit note"
                              value={actionNotes[st._id] || ''}
                              onChange={(e) =>
                                setActionNotes({ ...actionNotes, [st._id]: e.target.value })
                              }
                              className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                            />
                            {st.status === 'PENDING_SETTLEMENT' && (
                              <button
                                type="button"
                                onClick={() => handleSettlementAction(st._id, 'START_REVIEW')}
                                className="rounded bg-slate-800 px-2.5 py-1 font-bold text-white"
                              >
                                Review
                              </button>
                            )}
                            {['PENDING_SETTLEMENT', 'UNDER_REVIEW'].includes(st.status) && (
                              <button
                                type="button"
                                onClick={() => handleSettlementAction(st._id, 'APPROVE')}
                                className="rounded bg-teal-700 px-2.5 py-1 font-bold text-white"
                              >
                                Approve
                              </button>
                            )}
                            {st.status === 'APPROVED' && (
                              <button
                                type="button"
                                onClick={() => handleSettlementAction(st._id, 'MARK_PAID')}
                                className="rounded bg-emerald-600 px-2.5 py-1 font-bold text-white"
                              >
                                Record as Paid
                              </button>
                            )}
                            {['PENDING_SETTLEMENT', 'UNDER_REVIEW', 'APPROVED'].includes(st.status) && (
                              <button
                                type="button"
                                onClick={() => handleSettlementAction(st._id, 'MARK_FAILED')}
                                className="rounded bg-rose-600 px-2.5 py-1 font-bold text-white"
                              >
                                Mark Failed
                              </button>
                            )}
                            {st.status === 'PAID' && (
                              <button
                                type="button"
                                onClick={() => handleSettlementAction(st._id, 'REVERSE')}
                                className="rounded bg-amber-600 px-2.5 py-1 font-bold text-white"
                              >
                                Reverse Settlement
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'COD' && cod && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Banknote className="h-4 w-4 text-amber-600" />
                <span>COD Cash Records ({cod.records?.length || 0})</span>
              </h2>
              {cod.records?.length === 0 ? (
                <p className="text-xs text-slate-400">No COD cash collection submissions recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {cod.records.map((rec: any) => (
                    <div key={rec._id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {rec.shopOrderCode || rec.orderNumber} · Partner: {rec.collectorPartnerName}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold">
                          {rec.status} ({rec.discrepancyType})
                        </span>
                      </div>
                      <p className="text-slate-600">
                        Expected: <strong>{fmt(rec.expectedAmountPaise)}</strong> · Collected:{' '}
                        <strong>{fmt(rec.collectedAmountPaise)}</strong> · Diff:{' '}
                        <strong>{fmt(rec.discrepancyPaise)}</strong> · Cash Holder: {rec.cashHolder}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Reconciliation note"
                          value={actionNotes[rec._id] || ''}
                          onChange={(e) => setActionNotes({ ...actionNotes, [rec._id]: e.target.value })}
                          className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                        />
                        {rec.status !== 'RECONCILED' && (
                          <button
                            type="button"
                            onClick={() => handleCodAction(rec._id, 'MARK_REMITTED')}
                            className="rounded bg-emerald-600 px-2.5 py-1 font-bold text-white"
                          >
                            Mark Remitted & Reconciled
                          </button>
                        )}
                        {rec.status !== 'PAYMENT_DISPUTED' && (
                          <button
                            type="button"
                            onClick={() => handleCodAction(rec._id, 'DISPUTE')}
                            className="rounded bg-rose-600 px-2.5 py-1 font-bold text-white"
                          >
                            Dispute
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'LEDGER' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-slate-700" />
                <span>Append-Only Double-Entry Journal ({fin.recentLedger?.length || 0})</span>
              </h2>
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto text-xs">
                {(fin.recentLedger || []).map((e: any) => (
                  <div key={e._id} className="rounded-xl border border-slate-200 p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        {e.transactionRef} · {e.transactionType}
                      </span>
                      <span className="font-black text-slate-900">{fmt(e.amountPaise)}</span>
                    </div>
                    <p className="text-[11px] text-slate-600">{e.reason}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(e.lines || []).map((l: any, idx: number) => (
                        <span
                          key={idx}
                          className={`rounded px-2 py-0.5 text-[10px] font-mono ${
                            l.direction === 'DEBIT'
                              ? 'bg-sky-50 text-sky-900 border border-sky-200'
                              : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                          }`}
                        >
                          {l.direction} {l.account} ({l.entityType}) = {l.amountPaise}p
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
