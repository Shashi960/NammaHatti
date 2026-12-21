'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Order, OrderStatus } from '@/types/order';
import { Shop } from '@/types/shop';
import { Badge } from '@/components/ui/Badge';
import {
  Store,
  Package,
  Truck,
  ArrowRight,
  Loader2,
  Pencil,
  Boxes,
} from 'lucide-react';

export default function BusinessDashboardPage() {
  const { user } = useAuth();
  const [shop, setShop] = useState<Shop | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [productCount, setProductCount] = useState<number>(0);
  const [lowStockCount, setLowStockCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadDashboard = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/business/dashboard');
      const data = await res.json();
      if (res.ok) {
        setShop(data.shop || null);
        setOrders(data.orders || []);
        const prods = data.products || [];
        setProductCount(prods.length);
        setLowStockCount(
          prods.filter((p: any) => p.availability === 'LOW_STOCK' || p.stock <= 3).length
        );
      }
    } catch (err) {
      console.error('Failed to load business dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void loadDashboard();
  }, [user]);

  const handleUpdateStatus = async (orderId: string, nextStatus: OrderStatus) => {
    setUpdatingId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, note: `Updated by merchant to ${nextStatus}` }),
      });
      if (res.ok) {
        await loadDashboard();
      }
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#0f766e]" />
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <Store className="mx-auto h-12 w-12 text-[#0f766e]" />
        <h1 className="text-xl font-bold text-slate-900">Complete Your Store Setup</h1>
        <p className="text-xs text-slate-500">
          Register your business details and physical map coordinates to start adding products.
        </p>
        <Link
          href="/business/shop-details"
          className="inline-block rounded-full bg-[#0f766e] px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-teal-800"
        >
          Register Shop Details →
        </Link>
      </div>
    );
  }

  const pendingOrders = orders.filter((o) => o.orderStatus === 'PENDING');
  const preparingOrders = orders.filter((o) => ['SHOP_CONFIRMED', 'PREPARING'].includes(o.orderStatus));
  const readyOrders = orders.filter((o) => o.orderStatus === 'READY_FOR_PICKUP');
  const completedOrders = orders.filter((o) => o.orderStatus === 'COMPLETED');
  const totalSales = orders
    .filter((o) => o.orderStatus !== 'CANCELLED')
    .reduce((sum, o) => sum + o.subtotal, 0);

  return (
    <div className="p-4 sm:p-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {shop.businessName}
            </h1>
            {shop.verificationStatus === 'VERIFIED' ? (
              <Badge type="verified-shop" />
            ) : (
              <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
                Status: {shop.verificationStatus}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {shop.address}, {shop.location?.city} · Hours: {shop.openingTime} - {shop.closingTime}
            {shop.minOrderAmount ? ` · Min Order: ₹${shop.minOrderAmount}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/business/settings"
            className="flex items-center space-x-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <Pencil className="h-3.5 w-3.5 text-[#0f766e]" />
            <span>Edit Shop Details</span>
          </Link>
          <Link
            href="/business/products"
            className="flex items-center space-x-1.5 rounded-full bg-[#0f766e] px-4 py-2 text-xs font-semibold text-white shadow hover:bg-teal-800"
          >
            <Package className="h-4 w-4" />
            <span>Manage Products</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-slate-500">Gross Sales</span>
          <p className="text-2xl font-black text-slate-900">₹{totalSales}</p>
          <span className="text-[10px] text-emerald-600 font-semibold">{completedOrders.length} completed</span>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-amber-900">Pending Acceptance</span>
          <p className="text-2xl font-black text-amber-950">{pendingOrders.length}</p>
          <span className="text-[10px] text-amber-700">Needs confirmation</span>
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-blue-900">Preparing & Ready</span>
          <p className="text-2xl font-black text-blue-950">{preparingOrders.length + readyOrders.length}</p>
          <span className="text-[10px] text-blue-700">{readyOrders.length} ready for pickup</span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <Boxes className="h-3.5 w-3.5" /> Catalog & Stock
          </span>
          <p className="text-2xl font-black text-slate-900">{productCount}</p>
          <span className="text-[10px] text-amber-700 font-semibold">{lowStockCount} low stock</span>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">Recent Incoming Orders</h2>
          <Link href="/business/orders" className="text-xs font-semibold text-[#0f766e] hover:underline flex items-center gap-1">
            <span>View Full Order Queue</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {orders.slice(0, 6).map((ord) => (
          <div
            key={ord._id}
            className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm text-slate-900">#{ord.orderNumber}</span>
                <span className="text-xs text-slate-500">₹{ord.subtotal}</span>
                <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                  {ord.orderStatus.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Items: {ord.items.map((it) => `${it.name} x${it.quantity}`).join(', ')}
              </p>
              <p className="text-[11px] text-slate-500">
                Destination Locality: {ord.deliveryLocation?.city || 'Customer Area'}
              </p>
              {ord.travellerName && (
                <p className="text-[11px] font-semibold text-[#0f766e] flex items-center gap-1">
                  <Truck className="h-3.5 w-3.5" />
                  <span>Assigned Partner: {ord.travellerName}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {ord.orderStatus === 'PENDING' && (
                <button
                  type="button"
                  disabled={updatingId === ord._id}
                  onClick={() => void handleUpdateStatus(ord._id, 'SHOP_CONFIRMED')}
                  className="rounded-full bg-[#0f766e] px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                >
                  Accept Order
                </button>
              )}
              {ord.orderStatus === 'SHOP_CONFIRMED' && (
                <button
                  type="button"
                  disabled={updatingId === ord._id}
                  onClick={() => void handleUpdateStatus(ord._id, 'PREPARING')}
                  className="rounded-full bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                >
                  Mark Preparing
                </button>
              )}
              {['SHOP_CONFIRMED', 'PREPARING'].includes(ord.orderStatus) && (
                <button
                  type="button"
                  disabled={updatingId === ord._id}
                  onClick={() => void handleUpdateStatus(ord._id, 'READY_FOR_PICKUP')}
                  className="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  Ready for Pickup
                </button>
              )}
            </div>
          </div>
        ))}

        {orders.length === 0 && (
          <p className="text-center text-xs text-slate-400 py-8">No orders received yet.</p>
        )}
      </div>
    </div>
  );
}
