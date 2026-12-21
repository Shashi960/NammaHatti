'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Order, OrderStatus } from '@/types/order';
import { Shop } from '@/types/shop';
import { Badge } from '@/components/ui/Badge';
import { formatRupeesFromPaise } from '@/lib/money';
import { getShopSubmissionChecklist, OWNER_SUBMITTABLE_FROM } from '@/lib/shopVerification';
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
  Check,
  Send,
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
  const { selectedStoreId, refreshStores } = useBusinessStore();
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

  const [submitConsent, setSubmitConsent] = useState(false);
  const [responseNote, setResponseNote] = useState('');
  const [submittingVerification, setSubmittingVerification] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setSubmitFeedback(null);
    if (!submitConsent) {
      setSubmitFeedback({
        type: 'err',
        text: 'Please accept the Draft Shop Agreement before submitting for verification.',
      });
      return;
    }
    setSubmittingVerification(true);
    try {
      const res = await fetch(`/api/business/stores/${shop._id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consentAccepted: submitConsent,
          responseNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitFeedback({ type: 'err', text: data.error || 'Submission failed' });
      } else {
        setSubmitFeedback({
          type: 'ok',
          text: 'Store submitted for admin verification.',
        });
        setResponseNote('');
        await Promise.all([loadDashboard(), refreshStores()]);
      }
    } catch {
      setSubmitFeedback({ type: 'err', text: 'Network error submitting store' });
    } finally {
      setSubmittingVerification(false);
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
          Your business account does not have any stores yet. Create your store draft, complete your required checklist, and submit for independent admin verification.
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

  const checklist = getShopSubmissionChecklist(shop);
  const canSubmit = OWNER_SUBMITTABLE_FROM.includes(shop.verificationStatus);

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
          className="rounded-2xl border border-amber-300 bg-amber-50/90 p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-amber-950">
                <p className="font-bold text-sm">
                  Store Verification Status: {shop.verificationStatus.replace(/_/g, ' ')}
                </p>
                <p>
                  This store remains hidden from public discovery and cannot receive customer orders until independently approved by an admin. You may manage your store profile and draft catalog while awaiting approval.
                </p>
                {shop.decisionReason && (
                  <p className="mt-1 rounded bg-white/80 px-2.5 py-1.5 border border-amber-200 font-semibold">
                    Admin Note: {shop.decisionReason}
                  </p>
                )}
              </div>
            </div>
            <Link
              href={`/business/products?storeId=${shop._id}`}
              className="shrink-0 rounded-full bg-amber-800 px-4 py-2 text-xs font-bold text-white hover:bg-amber-900 text-center"
            >
              Manage Draft Catalog
            </Link>
          </div>

          {canSubmit && (
            <form
              onSubmit={handleSubmitVerification}
              className="rounded-xl border border-amber-200 bg-white p-4 space-y-3 text-xs"
            >
              <p className="font-bold text-slate-900">Verification Submission Checklist</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {checklist.items.map((it) => (
                  <div key={it.key} className="flex items-center gap-2 text-slate-700">
                    <span
                      className={`h-4 w-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                        it.complete ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {it.complete ? <Check className="h-3 w-3" /> : '!'}
                    </span>
                    <span>{it.label}</span>
                  </div>
                ))}
              </div>

              {shop.verificationStatus === 'ADDITIONAL_INFORMATION_REQUIRED' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Response to Admin Request
                  </label>
                  <input
                    type="text"
                    required
                    value={responseNote}
                    onChange={(e) => setResponseNote(e.target.value)}
                    placeholder="Confirm updated details requested by reviewer..."
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
              )}

              <label className="flex items-start gap-2 text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={submitConsent}
                  onChange={(e) => setSubmitConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0f766e]"
                />
                <span>
                  I confirm all store details are accurate and agree to the{' '}
                  <Link href="/shop-agreement" target="_blank" className="font-bold text-[#0f766e] underline">
                    Draft Shop Agreement
                  </Link>
                  .
                </span>
              </label>

              {submitFeedback && (
                <p
                  className={`font-semibold ${
                    submitFeedback.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {submitFeedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={submittingVerification || !checklist.ready}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0f766e] px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {submittingVerification
                    ? 'Submitting...'
                    : shop.verificationStatus === 'DRAFT'
                    ? 'Submit Store for Verification'
                    : 'Resubmit for Verification'}
                </span>
              </button>
            </form>
          )}
        </div>
      )}

      {shop.pendingChanges?.status === 'PENDING_REVIEW' && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-950 flex items-center justify-between gap-3">
          <span>
            <strong>Pending Profile Changes Under Review:</strong> Updated{' '}
            {Object.keys(shop.pendingChanges.proposedFields || {}).join(', ')} awaiting admin approval. Currently approved store details remain live.
          </span>
          <Link href={`/business/stores/edit?storeId=${shop._id}`} className="font-bold underline shrink-0">
            View Edit Store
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
            {shop.minOrderAmount ? ` · Min Order: ₹${shop.minOrderAmount}` : ''} ·{' '}
            {shop.contactVerified ? 'Contact Verified ✓' : 'Contact Unverified'}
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
