'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Order, OrderStatus } from '@/types/order';
import { Shop } from '@/types/shop';
import { Badge } from '@/components/ui/Badge';
import { formatRupeesFromPaise } from '@/lib/money';
import {
  Store,
  Package,
  Truck,
  ArrowRight,
  Loader2,
  Pencil,
  Boxes,
  PlusCircle,
  Clock,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';

interface StoreDashboardStats {
  totalProducts: number;
  availableProducts: number;
  lowStockProducts: number;
  outOfStockProducts: number;
  todaysOrdersCount: number;
  pendingOrdersCount: number;
  completedOrdersCount: number;
  todaysSalesPaise: number;
  totalSalesPaise: number;
}

interface AllStoresSummary {
  totalStores: number;
  verifiedStores: number;
  pendingStores: number;
  totalProducts: number;
  totalOrders: number;
  totalSalesPaise: number;
}

export default function BusinessDashboardPage() {
  const { user } = useAuth();
  const { selectedStoreId } = useBusinessStore();
  const [shop, setShop] = useState<Shop | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<StoreDashboardStats>({
    totalProducts: 0,
    availableProducts: 0,
    lowStockProducts: 0,
    outOfStockProducts: 0,
    todaysOrdersCount: 0,
    pendingOrdersCount: 0,
    completedOrdersCount: 0,
    todaysSalesPaise: 0,
    totalSalesPaise: 0,
  });
  const [allSummary, setAllSummary] = useState<AllStoresSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      setLoading(true);
      const q = selectedStoreId ? `?storeId=${encodeURIComponent(selectedStoreId)}` : '';
      const res = await fetch(`/api/business/dashboard${q}`);
      const data = await res.json();
      if (res.ok) {
        setShop(data.shop || null);
        setOrders(data.orders || []);
        if (data.stats) setStats(data.stats);
        if (data.allStoresSummary) setAllSummary(data.allStoresSummary);
      }
    } catch (err) {
      console.error('Failed to load business dashboard:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId]);

  useEffect(() => {
    if (user) void loadDashboard();
  }, [user, loadDashboard]);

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
      <div className="mx-auto max-w-xl p-8 text-center space-y-4">
        <Store className="mx-auto h-12 w-12 text-[#0f766e]" />
        <h1 className="text-2xl font-extrabold text-slate-900">Register Your First Store</h1>
        <p className="text-xs text-slate-500">
          Your business account does not have any stores yet. Register your store profile, operating hours, and physical map coordinates to start adding draft products.
        </p>
        <Link
          href="/business/stores/new"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0f766e] px-6 py-2.5 text-xs font-bold text-white shadow hover:bg-teal-800"
        >
          <PlusCircle className="h-4 w-4" />
          <span>Add New Store →</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 space-y-6">
      {allSummary && allSummary.totalStores > 1 && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-bold text-slate-900">
              All Owned Stores Summary ({allSummary.totalStores}):
            </span>
            <span className="text-emerald-700 font-semibold">
              {allSummary.verifiedStores} Verified
            </span>
            <span className="text-amber-700 font-semibold">
              {allSummary.pendingStores} Pending
            </span>
            <span className="text-slate-600">{allSummary.totalProducts} Active Products</span>
            <span className="text-slate-600">
              Total Sales: {formatRupeesFromPaise(allSummary.totalSalesPaise)}
            </span>
          </div>
          <Link href="/business/stores" className="font-bold text-[#0f766e] hover:underline">
            Manage All Stores →
          </Link>
        </div>
      )}

      {shop.verificationStatus !== 'VERIFIED' && (
        <div
          data-testid="pending-verification-screen"
          className="rounded-2xl border border-amber-300 bg-amber-50/90 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-amber-950">
              <p className="font-bold text-sm">
                Store Verification Status: {shop.verificationStatus}
              </p>
              <p>
                This store is hidden from customer discovery and cannot receive orders until approved by an admin. You can prepare your store profile, upload shopfront photos, add draft products, and set initial inventory now.
              </p>
            </div>
          </div>
          <Link
            href={`/business/products?storeId=${shop._id}`}
            className="shrink-0 rounded-full bg-amber-800 px-4 py-2 text-xs font-bold text-white hover:bg-amber-900 text-center"
          >
            Prepare Draft Catalog
          </Link>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {shop.businessName}
            </h1>
            {shop.verificationStatus === 'VERIFIED' ? (
              <Badge type="verified-shop" />
            ) : (
              <span className="rounded bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 border border-amber-200">
                {shop.verificationStatus}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {shop.address}, {shop.location?.city} · Hours: {shop.openingTime} – {shop.closingTime}
            {shop.minOrderAmount ? ` · Min Order: ₹${shop.minOrderAmount}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/business/stores/edit?storeId=${shop._id}`}
            className="flex items-center space-x-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <Pencil className="h-3.5 w-3.5 text-[#0f766e]" />
            <span>Edit Store</span>
          </Link>
          <Link
            href={`/business/products?storeId=${shop._id}`}
            className="flex items-center space-x-1.5 rounded-full bg-[#0f766e] px-4 py-2 text-xs font-semibold text-white shadow hover:bg-teal-800"
          >
            <Package className="h-4 w-4" />
            <span>Manage Products</span>
          </Link>
        </div>
      </div>

      {/* Store-Scoped Real DB Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-slate-500">Today&apos;s Sales</span>
          <p className="text-2xl font-black text-slate-900">
            {formatRupeesFromPaise(stats.todaysSalesPaise)}
          </p>
          <span className="text-[11px] text-slate-500">
            Total Store Sales: {formatRupeesFromPaise(stats.totalSalesPaise)}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-amber-600" /> Orders Today & Pending
          </span>
          <p className="text-2xl font-black text-slate-900">{stats.todaysOrdersCount}</p>
          <span className="text-[11px] font-semibold text-amber-700">
            {stats.pendingOrdersCount} pending confirmation
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Completed Orders
          </span>
          <p className="text-2xl font-black text-slate-900">{stats.completedOrdersCount}</p>
          <span className="text-[11px] text-emerald-700 font-semibold">
            Verification: {shop.verificationStatus}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <Boxes className="h-3.5 w-3.5" /> Catalog ({stats.totalProducts})
          </span>
          <p className="text-2xl font-black text-slate-900">{stats.availableProducts}</p>
          <span className="text-[11px] text-amber-700 font-semibold">
            Available · {stats.lowStockProducts} low stock
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            Recent Orders — {shop.businessName}
          </h2>
          <Link
            href={`/business/orders?storeId=${shop._id}`}
            className="text-xs font-semibold text-[#0f766e] hover:underline flex items-center gap-1"
          >
            <span>View Store Order Queue</span>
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
                Destination Locality: {ord.deliveryLocation?.city || 'Customer Locality'}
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
          <p className="text-center text-xs text-slate-400 py-8">
            No orders received for {shop.businessName} yet.
          </p>
        )}
      </div>
    </div>
  );
}
