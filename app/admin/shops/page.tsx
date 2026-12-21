'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Store, Loader2 } from 'lucide-react';
import { ShopProfileForm } from '@/components/shop/ShopProfileForm';

function AdminShopsContent() {
  const searchParams = useSearchParams();
  const editParam = searchParams.get('edit');

  const [shops, setShops] = useState<any[]>([]);
  const [editingShop, setEditingShop] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  const loadShops = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/shops');
      const data = await res.json();
      if (data.shops) {
        setShops(data.shops);
        if (editParam) {
          const match = data.shops.find((s: any) => s._id === editParam);
          if (match) setEditingShop(match);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadShops();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editParam]);

  const handleStatus = async (
    shop: any,
    status: 'VERIFIED' | 'REJECTED' | 'SUSPENDED'
  ) => {
    setMessage('');
    let reason: string | undefined;
    if (status === 'REJECTED' || status === 'SUSPENDED' || (status === 'VERIFIED' && shop.verificationStatus === 'SUSPENDED')) {
      const entered = typeof window !== 'undefined'
        ? window.prompt(`Enter reason for setting ${shop.businessName} to ${status}:`, `Admin ${status.toLowerCase()} after review`)
        : `Admin ${status.toLowerCase()} after review`;
      if (!entered || entered.trim().length < 5) {
        setMessage('A decision reason (at least 5 characters) is required for rejection, suspension, or restoration.');
        return;
      }
      reason = entered.trim();
    }
    const res = await fetch('/api/admin/verify-shop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopId: shop._id,
        status,
        reason,
        expectedReviewVersion: shop.reviewVersion,
        note: reason || `Admin set ${status}`,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setMessage(`Shop status updated to ${status}.`);
      await loadShops();
    } else {
      setMessage(data.error || 'Could not update shop status.');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
      </div>
    );
  }

  if (editingShop) {
    return (
      <div className="mx-auto max-w-3xl p-4 sm:p-8 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h1 className="text-xl font-extrabold text-slate-900">
            Admin Edit Shop: {editingShop.businessName}
          </h1>
          <button
            type="button"
            onClick={() => setEditingShop(null)}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
          >
            Back to Shops List
          </button>
        </div>
        <ShopProfileForm
          mode="edit"
          initialShop={editingShop}
          backHref="/admin/shops"
          onSaved={() => {
            setEditingShop(null);
            void loadShops();
          }}
        />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Store className="h-6 w-6 text-[#0f766e]" />
            <span>Registered Shops</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">Manage all verified, pending, rejected, and suspended stores.</p>
        </div>
        <span className="text-xs font-bold text-slate-700">{shops.length} Total</span>
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {message}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
        {shops.map((s) => (
          <div key={s._id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm text-slate-900">{s.businessName}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{s.category}</span>
                <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0f766e]">{s.verificationStatus}</span>
                {s.contactVerified && (
                  <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    Contact Verified ({s.contactVerificationMethod || 'MANUAL'})
                  </span>
                )}
                {s.pendingChanges?.status === 'PENDING_REVIEW' && (
                  <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    Pending Edit Review
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">{s.address}, {s.location?.city}</p>
              <p className="text-[11px] text-slate-500">Contact: {s.contactName} · {s.phone} · {s.email}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/admin/verification"
                className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-[#0f766e] hover:bg-teal-100"
              >
                Review
              </Link>
              <button
                type="button"
                onClick={() => setEditingShop(s)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Edit Details
              </button>
              {['PENDING_VERIFICATION', 'UNDER_REVIEW', 'SUSPENDED'].includes(s.verificationStatus) && (
                <button
                  type="button"
                  onClick={() => void handleStatus(s, 'VERIFIED')}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {s.verificationStatus === 'SUSPENDED' ? 'Restore' : 'Approve'}
                </button>
              )}
              {s.verificationStatus !== 'SUSPENDED' && s.verificationStatus !== 'DRAFT' && (
                <button
                  type="button"
                  onClick={() => void handleStatus(s, 'SUSPENDED')}
                  className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                >
                  Suspend
                </button>
              )}
            </div>
          </div>
        ))}
        {shops.length === 0 && (
          <div className="p-8 text-center text-xs text-slate-400">No shops registered yet.</div>
        )}
      </div>
    </div>
  );
}

export default function AdminShopsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-slate-500">Loading shops...</div>}>
      <AdminShopsContent />
    </Suspense>
  );
}
