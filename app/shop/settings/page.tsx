'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Shop } from '@/types/shop';
import { ShopProfileForm } from '@/components/shop/ShopProfileForm';
import { Badge } from '@/components/ui/Badge';
import { Store, ArrowLeft, Loader2 } from 'lucide-react';

function ShopSettingsContent() {
  const searchParams = useSearchParams();
  const shopIdParam = searchParams.get('shopId');
  const { user, loading: authLoading } = useAuth();

  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const backHref = user?.role === 'ADMIN' ? '/admin/dashboard' : '/shop/dashboard';

  useEffect(() => {
    if (authLoading) return;
    if (!user || !['SHOP', 'ADMIN'].includes(user.role)) {
      setLoading(false);
      return;
    }

    async function loadShop() {
      try {
        setLoading(true);
        setError('');
        if (shopIdParam) {
          const res = await fetch(`/api/shops/${encodeURIComponent(shopIdParam)}`);
          const data = await res.json();
          if (!res.ok || !data.shop) {
            setError(data.error || 'Failed to load shop details');
          } else {
            setShop(data.shop);
          }
        } else {
          const res = await fetch('/api/shops?mine=true');
          const data = await res.json();
          const myShop = data.shops?.[0] || null;
          setShop(myShop);
        }
      } catch {
        setError('Network error loading shop details');
      } finally {
        setLoading(false);
      }
    }

    void loadShop();
  }, [authLoading, user, shopIdParam]);

  if (authLoading || loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#0f766e]" />
      </div>
    );
  }

  if (!user || !['SHOP', 'ADMIN'].includes(user.role)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-4 space-y-3">
        <Store className="h-10 w-10 text-slate-400" />
        <p className="text-slate-700 font-semibold text-sm">
          Shop merchant or administrator account required
        </p>
        <Link href="/login" className="text-xs font-semibold text-[#0f766e] underline">
          Sign In to Continue
        </Link>
      </div>
    );
  }

  if (!shop && !error) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <Store className="mx-auto h-12 w-12 text-[#0f766e]" />
        <h1 className="text-xl font-bold text-slate-900">No Store Registered Yet</h1>
        <p className="text-xs text-slate-500">
          Register your shop first so you can manage your details, timings, and products.
        </p>
        <Link
          href="/shop/setup"
          className="inline-block rounded-full bg-[#0f766e] px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-teal-800"
        >
          Register Your Shop
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <Link
            href={backHref}
            className="inline-flex items-center space-x-1 text-xs font-semibold text-slate-500 hover:text-[#0f766e] mb-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Dashboard</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Edit Shop Details
            </h1>
            {shop?.verificationStatus === 'VERIFIED' ? (
              <Badge type="verified-shop" />
            ) : shop ? (
              <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
                Status: {shop.verificationStatus}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Update store name, category, contact information, opening hours, or physical map pin.
          </p>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-700">
          {error}
        </div>
      ) : (
        <ShopProfileForm
          mode="edit"
          initialShop={shop}
          backHref={backHref}
          onSaved={(updated) => setShop(updated)}
        />
      )}
    </div>
  );
}

export default function ShopSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#0f766e]" />
        </div>
      }
    >
      <ShopSettingsContent />
    </Suspense>
  );
}
