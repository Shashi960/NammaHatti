'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  IndianRupee,
  Loader2,
  Banknote,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Award,
} from 'lucide-react';

function fmt(paise: number | undefined | null) {
  return `₹${(((paise || 0) / 100)).toFixed(2)}`;
}

export default function PartnerEarningsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [codItems, setCodItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [codInputs, setCodInputs] = useState<Record<string, string>>({});
  const [codNotes, setCodNotes] = useState<Record<string, string>>({});
  const [submittingCod, setSubmittingCod] = useState<string | null>(null);
  const [codFeedback, setCodFeedback] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [eRes, cRes] = await Promise.all([
        fetch('/api/partner/earnings'),
        fetch('/api/partner/cod'),
      ]);
      const eJson = await eRes.json();
      if (!eRes.ok) {
        setError(eJson.error || 'Unable to load earnings.');
      } else {
        setData(eJson);
      }
      if (cRes.ok) {
        const cJson = await cRes.json();
        setCodItems(cJson.items || []);
        const initVals: Record<string, string> = {};
        for (const item of cJson.items || []) {
          if (item.codStatus === 'PAYMENT_PENDING' || item.codStatus === 'RECONCILIATION_PENDING') {
            initVals[item.orderId] = (item.expectedAmountPaise / 100).toFixed(2);
          }
        }
        setCodInputs((prev) => ({ ...initVals, ...prev }));
      }
    } catch {
      setError('Failed to fetch earnings summary.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    loadData();
  }, [user]);

  const handleSubmitCod = async (orderId: string) => {
    const val = Number(codInputs[orderId]);
    if (!Number.isFinite(val) || val < 0) {
      setCodFeedback('Enter a valid cash amount collected.');
      return;
    }
    setSubmittingCod(orderId);
    setCodFeedback('');
    try {
      const res = await fetch('/api/partner/cod', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          collectedAmountRupees: val,
          note: codNotes[orderId] || '',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCodFeedback(json.error || 'Could not record COD collection.');
      } else {
        setCodFeedback(
          json.codRecord?.discrepancyPaise === 0
            ? 'COD cash collection recorded (Exact Match).'
            : `COD recorded with ${json.codRecord?.discrepancyType} flag for admin review.`
        );
        await loadData();
      }
    } finally {
      setSubmittingCod(null);
    }
  };

  const s = data?.summary;

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <IndianRupee className="h-6 w-6 text-[#ea580c]" />
          <span>Partner Earnings, Tips & COD Ledger</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Ledger-backed earnings recognized only upon verified clean delivery completion. COD cash handover is tracked separately from Delivery PIN verification.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {codFeedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {codFeedback}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#ea580c]" />
        </div>
      ) : data ? (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">Today · Week · Month</p>
              <p className="text-xl font-black text-slate-900 mt-1">{fmt(s?.todayEarningsPaise)}</p>
              <p className="text-[11px] text-slate-500 mt-1">
                7d: {fmt(s?.weeklyEarningsPaise)} · 30d: {fmt(s?.monthlyEarningsPaise)}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <p className="text-[11px] font-semibold text-emerald-900 uppercase">Available Settlement</p>
              <p
                data-testid="partner-available-balance"
                className="text-2xl font-black text-emerald-950 mt-1"
              >
                {fmt(s?.availableSettlementBalancePaise)}
              </p>
              <p className="text-[11px] text-emerald-800 mt-1">
                Base: {fmt(s?.payableBasePaise)} · Tips: {fmt(s?.payableTipsPaise)}
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <p className="text-[11px] font-semibold text-amber-900 uppercase">COD Cash Held / Owed</p>
              <p
                data-testid="partner-cod-held"
                className="text-2xl font-black text-amber-950 mt-1"
              >
                {fmt(s?.codCashHeldPaise)}
              </p>
              <p className="text-[11px] text-amber-800 mt-1">
                In-Flight Pending: {fmt(s?.pendingInFlightPaise)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">Settled Payouts</p>
              <p className="text-2xl font-black text-slate-900 mt-1">{fmt(s?.settledPaise)}</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Reserved Pending: {fmt(s?.pendingSettlementReservedPaise)}
              </p>
            </div>
          </div>

          {/* COD Cash Collection & Reconciliation */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Banknote className="h-4 w-4 text-amber-600" />
                <span>Cash-on-Delivery (COD) Collection & Reconciliation</span>
              </h2>
              <span className="text-[11px] text-slate-500">
                Delivery PIN alone does not confirm cash received
              </span>
            </div>

            {codItems.length === 0 ? (
              <p className="text-xs text-slate-400">No delivered COD orders awaiting collection.</p>
            ) : (
              <div className="space-y-3">
                {codItems.map((item) => {
                  const needsEntry =
                    item.codStatus === 'PAYMENT_PENDING' ||
                    item.codStatus === 'RECONCILIATION_PENDING';
                  return (
                    <div
                      key={item.orderId}
                      data-testid={`cod-row-${item.orderId}`}
                      className="rounded-xl border border-slate-200 p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          {item.shopOrderCode || item.orderNumber} · {item.shopName}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          Expected COD: <strong>{fmt(item.expectedAmountPaise)}</strong> · Status:{' '}
                          <span className="font-bold text-slate-800">{item.codStatus}</span>
                          {item.cashHolder && ` (Cash Holder: ${item.cashHolder})`}
                        </p>
                        {item.collectedAmountPaise !== null && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Recorded Collected: {fmt(item.collectedAmountPaise)}
                            {item.discrepancyPaise !== 0 &&
                              ` · Discrepancy: ${item.discrepancyType} (${fmt(item.discrepancyPaise)})`}
                          </p>
                        )}
                      </div>

                      {needsEntry ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={codInputs[item.orderId] ?? ''}
                            onChange={(e) =>
                              setCodInputs({ ...codInputs, [item.orderId]: e.target.value })
                            }
                            placeholder="Cash ₹"
                            className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="text"
                            value={codNotes[item.orderId] ?? ''}
                            onChange={(e) =>
                              setCodNotes({ ...codNotes, [item.orderId]: e.target.value })
                            }
                            placeholder="Note (optional)"
                            className="w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={submittingCod === item.orderId}
                            onClick={() => handleSubmitCod(item.orderId)}
                            className="rounded-lg bg-[#ea580c] px-3 py-1.5 font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                          >
                            {submittingCod === item.orderId ? 'Saving...' : 'Record Cash Collected'}
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 font-bold text-slate-700 shrink-0">
                          {item.codStatus === 'RECONCILED' ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 text-amber-600" />
                          )}
                          {item.codStatus}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Trip-Wise & Order-Wise Earnings */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900">Trip-Wise Breakdown</h2>
              {data.tripEarnings?.length ? (
                <div className="space-y-2 text-xs">
                  {data.tripEarnings.map((t: any) => (
                    <div
                      key={t.tripId}
                      className="flex items-center justify-between border-b border-slate-100 pb-2"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{t.routeLabel}</p>
                        <p className="text-[11px] text-slate-500">
                          {t.travelDate || 'Direct'} · {t.ordersCount} order(s)
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-slate-900">{fmt(t.recognizedEarningsPaise)}</p>
                        {t.tipsPaise > 0 && (
                          <p className="text-[11px] text-teal-700">+{fmt(t.tipsPaise)} tips</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">No trip earnings yet.</p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Award className="h-4 w-4 text-teal-600" />
                <span>Order-Wise Earnings & Settlement History</span>
              </h2>
              {data.orderEarnings?.length ? (
                <div className="space-y-2 text-xs max-h-72 overflow-y-auto pr-1">
                  {data.orderEarnings.map((o: any) => (
                    <div
                      key={o.orderId}
                      className="flex items-center justify-between border-b border-slate-100 pb-2"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {o.shopOrderCode || o.orderNumber} ({o.deliveryType})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {o.shopName} · {o.orderStatus}
                          {o.earningsReversed
                            ? ' · REVERSED'
                            : o.earningsRecognized
                            ? ' · Recognized'
                            : ' · Pending clean delivery'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-slate-900">{fmt(o.travellerEarningsPaise)}</p>
                        {o.tipPaise > 0 && (
                          <p className="text-[11px] text-teal-700">+{fmt(o.tipPaise)} tip</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">No assigned order earnings yet.</p>
              )}
            </div>
          </div>

          {/* Settlements & Adjustments */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Manual Settlement Payouts</h2>
            {data.settlements?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="py-2 pr-3">Ref</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Mode</th>
                      <th className="py-2 pr-3">External Ref</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.settlements.map((st: any) => (
                      <tr key={st._id}>
                        <td className="py-2 pr-3 font-mono font-semibold">{st.settlementRef}</td>
                        <td className="py-2 pr-3 font-bold">{fmt(st.amountPaise)}</td>
                        <td className="py-2 pr-3">{st.paymentMode}</td>
                        <td className="py-2 pr-3">{st.externalReference || '—'}</td>
                        <td className="py-2 font-bold">{st.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                No manual settlements issued yet. Admins settle eligible balances manually.
              </p>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
