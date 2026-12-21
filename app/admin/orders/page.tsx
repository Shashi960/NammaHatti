'use client';

import React, { useEffect, useState } from 'react';
import { ClipboardList, Loader2 } from 'lucide-react';

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/orders?limit=100')
      .then((r) => r.json())
      .then((d) => {
        if (d.orders) setOrders(d.orders);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-6 w-6 text-[#0f766e]" />
            <span>Platform Orders</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">All marketplace orders (PINs/OTPs strictly redacted).</p>
        </div>
        <span className="text-xs font-bold text-slate-700">{orders.length} Orders</span>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" /></div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-sm">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-700">
              <tr>
                <th className="py-3 px-4">Order #</th>
                <th className="py-3 px-4">Shop</th>
                <th className="py-3 px-4">Destination</th>
                <th className="py-3 px-4">Total</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Partner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o._id}>
                  <td className="py-3 px-4 font-bold text-slate-900">#{o.orderNumber}</td>
                  <td className="py-3 px-4">{o.shopName}</td>
                  <td className="py-3 px-4">{o.deliveryLocation?.city}</td>
                  <td className="py-3 px-4 font-semibold">₹{o.total}</td>
                  <td className="py-3 px-4">{o.orderStatus}</td>
                  <td className="py-3 px-4">{o.travellerName || 'Unassigned'}</td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">No orders placed yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
