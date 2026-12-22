'use client';

import React, { useEffect, useState } from 'react';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { IndianRupee, Loader2, Store, AlertTriangle } from 'lucide-react';

function fmt(paise: number | undefined | null) {
  return `₹${(((paise || 0) / 100)).toFixed(2)}`;
}

export default function BusinessFinancesPage() {
  const { selectedStore, selectedStoreId } = useBusinessStore();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selectedStoreId) {
      setLoading(false);
      return;
    }
    if (typeof window !== 'undefined') {
      const urlStoreId = new URLSearchParams(window.location.search).get('storeId');
      if (urlStoreId && urlStoreId !== selectedStoreId) {
        return;
      }
    }
    let active = true;
    setLoading(true);
    setData(null);
    setError('');
    fetch(`/api/business/finances?storeId=${encodeURIComponent(selectedStoreId)}`, {
      headers: { 'x-store-id': selectedStoreId },
    })
      .then(async (r) => {
        const json = await r.json();
        if (!active) return;
        if (!r.ok) {
          setError(json.error || 'Could not load store financial dashboard.');
        } else {
          setData(json);
        }
      })
      .catch(() => {
        if (active) setError('Failed to load store finances.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedStoreId]);

  const s = data?.summary;

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <IndianRupee className="h-6 w-6 text-[#0f766e]" />
            <span>Store Financial Dashboard</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
            <Store className="h-3.5 w-3.5 text-[#0f766e]" />
            <span>
              Independent accounting for{' '}
              <strong>{selectedStore?.businessName || 'Selected Store'}</strong>. Commissions and payouts are computed from append-only ledger records.
            </span>
          </p>
        </div>
      </div>

      {!selectedStoreId && !loading && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-900">
          Select or register a store to view store-specific sales, commissions, and settlements.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">Gross Order Sales</p>
              <p className="text-2xl font-black text-slate-900 mt-1">{fmt(s?.grossSalesPaise)}</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Completed: {fmt(s?.completedSalesPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">Commission Deducted</p>
              <p className="text-2xl font-black text-slate-900 mt-1">{fmt(s?.commissionDeductedPaise)}</p>
              <p className="text-[11px] text-rose-600 mt-1">
                Cancelled/Refunded: {fmt(s?.cancelledOrRefundedPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <p className="text-[11px] font-semibold text-emerald-900 uppercase">Net Payable Balance</p>
              <p
                data-testid="shop-net-payable"
                className="text-2xl font-black text-emerald-950 mt-1"
              >
                {fmt(s?.availableSettlementBalancePaise)}
              </p>
              <p className="text-[11px] text-emerald-800 mt-1">
                Ledger Balance: {fmt(s?.currentPayableBalancePaise)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">Settlements</p>
              <p className="text-2xl font-black text-slate-900 mt-1">{fmt(s?.completedSettlementsPaise)}</p>
              <p className="text-[11px] text-amber-700 mt-1">
                Pending Payout: {fmt(s?.pendingSettlementPaise)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Store Orders Financial Breakdown</h2>
            {data.orders?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Order Ref</th>
                      <th className="py-2 pr-3">Destination Locality</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Subtotal</th>
                      <th className="py-2 pr-3">Commission</th>
                      <th className="py-2">Net Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.orders.map((o: any) => (
                      <tr key={o.orderId}>
                        <td className="py-2 pr-3 font-semibold">{o.shopOrderCode || o.orderNumber}</td>
                        <td className="py-2 pr-3 text-slate-600">{o.destinationCity}</td>
                        <td className="py-2 pr-3">
                          <span className="font-semibold">{o.orderStatus}</span>
                          {o.earningsReversed && (
                            <span className="ml-1 text-[10px] text-rose-600 font-bold">(Reversed)</span>
                          )}
                        </td>
                        <td className="py-2 pr-3">{fmt(o.subtotalPaise)}</td>
                        <td className="py-2 pr-3 text-slate-600">-{fmt(o.commissionPaise)}</td>
                        <td className="py-2 font-bold text-emerald-700">{fmt(o.netPayablePaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-400">No store orders recorded yet.</p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Settlement & Ledger History</h2>
            {data.settlements?.length ? (
              <div className="space-y-2 text-xs">
                {data.settlements.map((st: any) => (
                  <div
                    key={st._id}
                    className="flex items-center justify-between border-b border-slate-100 pb-2"
                  >
                    <span>
                      <strong>{st.settlementRef}</strong> · {st.paymentMode} ({st.externalReference || 'Pending Ref'})
                    </span>
                    <span className="font-bold">
                      {fmt(st.amountPaise)} · {st.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No settlements issued for this store yet.</p>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
