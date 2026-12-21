'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Order, OrderStatus } from '@/types/order';
import { ClipboardList, Truck, Loader2, Store } from 'lucide-react';

export default function BusinessOrdersPage() {
  const { user } = useAuth();
  const { selectedStoreId, selectedStore } = useBusinessStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!selectedStoreId) {
      setOrders([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(`/api/business/dashboard?storeId=${encodeURIComponent(selectedStoreId)}`);
      const data = await res.json();
      if (data.orders) setOrders(data.orders);
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId]);

  useEffect(() => {
    if (user) void loadOrders();
  }, [user, loadOrders]);

  const handleStatus = async (orderId: string, nextStatus: OrderStatus) => {
    setUpdatingId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) await loadOrders();
    } finally {
      setUpdatingId(null);
    }
  };

  if (!selectedStore) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <Store className="mx-auto h-10 w-10 text-[#0f766e]" />
        <p className="text-sm font-bold text-slate-900">Register a Store First</p>
        <Link
          href="/business/stores/new"
          className="inline-block rounded-full bg-[#0f766e] px-5 py-2 text-xs font-bold text-white"
        >
          Add New Store
        </Link>
      </div>
    );
  }

  const filtered =
    filter === 'ALL' ? orders : orders.filter((o) => o.orderStatus === filter);

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-6 w-6 text-[#0f766e]" />
            <span>Orders — {selectedStore.businessName}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Confirm, prepare, and mark store packages ready for pickup. Customer private details remain masked.
          </p>
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="ALL">All Orders ({orders.length})</option>
          <option value="PENDING">Pending</option>
          <option value="SHOP_CONFIRMED">Confirmed</option>
          <option value="PREPARING">Preparing</option>
          <option value="READY_FOR_PICKUP">Ready for Pickup</option>
          <option value="COMPLETED">Completed</option>
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ord) => (
            <div
              key={ord._id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-slate-900">#{ord.orderNumber}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    {ord.orderStatus.replace(/_/g, ' ')}
                  </span>
                  <span className="text-xs font-semibold text-[#0f766e]">₹{ord.subtotal}</span>
                </div>
                <p className="text-xs text-slate-600">
                  {ord.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}
                </p>
                <p className="text-[11px] text-slate-500">
                  Destination Locality: {ord.deliveryLocation?.city || 'Customer Locality'} ·{' '}
                  {ord.deliveryType}
                </p>
                {ord.travellerName && (
                  <p className="text-[11px] text-[#0f766e] font-semibold flex items-center gap-1">
                    <Truck className="h-3.5 w-3.5" /> Partner: {ord.travellerName}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {ord.orderStatus === 'PENDING' && (
                  <>
                    <button
                      type="button"
                      disabled={updatingId === ord._id}
                      onClick={() => void handleStatus(ord._id, 'SHOP_CONFIRMED')}
                      className="rounded-full bg-[#0f766e] px-4 py-1.5 text-xs font-bold text-white"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={updatingId === ord._id}
                      onClick={() => void handleStatus(ord._id, 'CANCELLED')}
                      className="rounded-full border border-rose-300 bg-rose-50 px-4 py-1.5 text-xs font-semibold text-rose-700"
                    >
                      Reject
                    </button>
                  </>
                )}
                {ord.orderStatus === 'SHOP_CONFIRMED' && (
                  <button
                    type="button"
                    disabled={updatingId === ord._id}
                    onClick={() => void handleStatus(ord._id, 'PREPARING')}
                    className="rounded-full bg-blue-600 px-4 py-1.5 text-xs font-bold text-white"
                  >
                    Mark Preparing
                  </button>
                )}
                {['SHOP_CONFIRMED', 'PREPARING'].includes(ord.orderStatus) && (
                  <button
                    type="button"
                    disabled={updatingId === ord._id}
                    onClick={() => void handleStatus(ord._id, 'READY_FOR_PICKUP')}
                    className="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white"
                  >
                    Ready for Pickup
                  </button>
                )}
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-400">
              No matching orders in {selectedStore.businessName}.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
