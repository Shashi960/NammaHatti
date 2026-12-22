'use client';

import React, { useEffect, useState } from 'react';
import { ClipboardList, Loader2, Package as PackageIcon, Search, ShieldAlert, CheckCircle } from 'lucide-react';

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [lookupInput, setLookupInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [selectedPkg, setSelectedPkg] = useState<any | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [resolveAction, setResolveAction] = useState('FLAG_FAILED_DELIVERY');
  const [resolveReason, setResolveReason] = useState('');
  const [resolving, setResolving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    fetch('/api/orders?limit=100')
      .then((r) => r.json())
      .then((d) => {
        if (d.orders) setOrders(d.orders);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleLookupPackage = async (pkgIdOverride?: string) => {
    const query = (pkgIdOverride ?? lookupInput).trim();
    if (!query) return;
    setLookupInput(query);
    setLookupLoading(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const res = await fetch(`/api/packages/lookup?packageId=${encodeURIComponent(query)}`);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Package lookup failed');
        setSelectedPkg(null);
      } else {
        setSelectedPkg(data.package);
        setSelectedOrder(data.order);
      }
    } catch {
      setErrorMsg('Failed to inspect package');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleResolveCustody = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg) return;
    setResolving(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const res = await fetch(`/api/admin/packages/${encodeURIComponent(selectedPkg.packageId)}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: resolveAction,
          reason: resolveReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to execute custody action');
      } else {
        setSelectedPkg(data.package);
        setSelectedOrder(data.order);
        setResolveReason('');
        setFeedback(`Recorded ${resolveAction} for ${selectedPkg.packageId}`);
        const ordersRes = await fetch('/api/orders?limit=100');
        const ordersData = await ordersRes.json();
        if (ordersData.orders) setOrders(ordersData.orders);
      }
    } catch {
      setErrorMsg('Custody resolution request failed');
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-6 w-6 text-[#0f766e]" />
            <span>Platform Orders &amp; Package Custody</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            All marketplace orders &amp; controlled custody exception resolution (raw Pickup &amp; Delivery PINs strictly redacted).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
            placeholder="Inspect Package ID (PK-...)"
            data-testid="admin-package-lookup-input"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-900 w-52"
          />
          <button
            type="button"
            onClick={() => void handleLookupPackage()}
            data-testid="admin-package-lookup-btn"
            className="inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
          >
            <Search className="h-3.5 w-3.5" />
            <span>{lookupLoading ? 'Loading...' : 'Inspect Custody'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle className="h-4 w-4 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      {selectedPkg && (
        <div
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
          data-testid="admin-custody-panel"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <PackageIcon className="h-4 w-4 text-[#0f766e]" />
                <span>
                  {selectedPkg.packageId} ({selectedPkg.shopOrderCode})
                </span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Shop: {selectedPkg.shopName} · Destination: {selectedPkg.destinationLocality?.city} · Partner:{' '}
                {selectedPkg.assignedPartnerName || 'Unassigned'}
              </p>
            </div>
            <span className="rounded-full bg-slate-900 px-3 py-1 text-[11px] font-bold text-white">
              {selectedPkg.custodyState}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
              <p className="text-[10px] font-bold uppercase text-slate-500">Pickup PIN Attempts</p>
              <p className="font-bold text-slate-900 mt-0.5">
                {selectedPkg.pickupPinAttempts ?? 0} / {selectedPkg.pickupPinMaxAttempts ?? 5}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
              <p className="text-[10px] font-bold uppercase text-slate-500">Delivery PIN Attempts</p>
              <p className="font-bold text-slate-900 mt-0.5">
                {selectedPkg.deliveryPinAttempts ?? 0} / {selectedPkg.deliveryPinMaxAttempts ?? 5}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
              <p className="text-[10px] font-bold uppercase text-slate-500">Order Status</p>
              <p className="font-bold text-slate-900 mt-0.5">{selectedOrder?.orderStatus || '—'}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
              <p className="text-[10px] font-bold uppercase text-slate-500">PIN Secrecy</p>
              <p className="font-semibold text-emerald-700 mt-0.5">Strictly Redacted</p>
            </div>
          </div>

          {/* Append-only Custody Events */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Append-Only Custody Ledger ({selectedPkg.custodyEvents?.length || 0})
            </p>
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-48 overflow-y-auto text-xs">
              {(selectedPkg.custodyEvents || []).map((ev: any) => (
                <div key={ev.eventId} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="text-slate-900">{ev.previousState} → {ev.newState}</strong> ·{' '}
                    <span className="text-slate-600">{ev.verificationMethod}</span> · {ev.reason}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {ev.actorRole} · {new Date(ev.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Controlled Exception / PIN Reissue Form */}
          <form
            onSubmit={handleResolveCustody}
            data-testid="admin-resolve-form"
            className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
              <ShieldAlert className="h-4 w-4 text-amber-700" />
              <span>Controlled Custody Exception &amp; PIN Rotation (Audit Logged)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={resolveAction}
                onChange={(e) => setResolveAction(e.target.value)}
                data-testid="admin-resolve-action-select"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
              >
                <option value="FLAG_FAILED_DELIVERY">Flag Failed Delivery</option>
                <option value="MARK_DAMAGED">Mark Package Damaged</option>
                <option value="MARK_LOST">Mark Package Lost</option>
                <option value="MARK_RETURNED_TO_SHOP">Mark Returned to Shop</option>
                <option value="REISSUE_PICKUP_PIN">Reissue Scoped Pickup PIN</option>
                <option value="REISSUE_DELIVERY_PIN">Reissue Scoped Delivery PIN</option>
                <option value="ADMIN_RESOLVE_CUSTODY">Mark Admin Resolved</option>
              </select>
              <input
                type="text"
                value={resolveReason}
                onChange={(e) => setResolveReason(e.target.value)}
                placeholder="Mandatory detailed audit reason (min 10 chars)..."
                data-testid="admin-resolve-reason-input"
                className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                required
                minLength={10}
              />
            </div>
            <button
              type="submit"
              disabled={resolving}
              data-testid="admin-resolve-submit-btn"
              className="rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {resolving ? 'Applying...' : 'Execute & Record Custody Action'}
            </button>
          </form>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-sm">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-700">
              <tr>
                <th className="py-3 px-4">Order Ref</th>
                <th className="py-3 px-4">Packages</th>
                <th className="py-3 px-4">Shop</th>
                <th className="py-3 px-4">Destination</th>
                <th className="py-3 px-4">Total</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Partner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => {
                const pkgList: string[] =
                  Array.isArray(o.packageIds) && o.packageIds.length > 0
                    ? o.packageIds
                    : o.packageId
                    ? [o.packageId]
                    : [];
                return (
                  <tr key={o._id}>
                    <td className="py-3 px-4 font-bold text-slate-900">
                      <div>{o.shopOrderCode || `#${o.orderNumber}`}</div>
                      {o.checkoutCode && (
                        <div className="text-[10px] font-normal text-slate-400">
                          Ref: {o.checkoutCode}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {pkgList.map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => void handleLookupPackage(pid)}
                            className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0f766e] hover:bg-teal-100"
                          >
                            {pid}
                          </button>
                        ))}
                        {pkgList.length === 0 && <span className="text-slate-400">—</span>}
                      </div>
                    </td>
                    <td className="py-3 px-4">{o.shopName}</td>
                    <td className="py-3 px-4">{o.deliveryLocation?.city}</td>
                    <td className="py-3 px-4 font-semibold">₹{o.total}</td>
                    <td className="py-3 px-4">{o.orderStatus}</td>
                    <td className="py-3 px-4">{o.travellerName || 'Unassigned'}</td>
                  </tr>
                );
              })}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No orders placed yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
