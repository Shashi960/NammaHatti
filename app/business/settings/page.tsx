'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Shop } from '@/types/shop';
import { ShopProfileForm } from '@/components/shop/ShopProfileForm';
import { Store, Loader2 } from 'lucide-react';

export default function BusinessSettingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading || !user) return;
    fetch('/api/business/dashboard')
      .then((r) => r.json())
      .then((d) => {
        if (d.shop) setShop(d.shop);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [authLoading, user]);

  if (authLoading || loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#0f766e]" />
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <Store className="mx-auto h-10 w-10 text-[#0f766e]" />
        <p className="text-sm font-bold text-slate-900">No Shop Profile Registered Yet</p>
        <Link
          href="/business/shop-details"
          className="inline-block rounded-full bg-[#0f766e] px-5 py-2 text-xs font-bold text-white"
        >
          Register Store Details
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900">Shop Settings</h1>
        <p className="text-xs text-slate-500 mt-1">
          Configure minimum order amounts, contact details, hours, and store location.
        </p>
      </div>
      <ShopProfileForm
        mode="edit"
        initialShop={shop}
        backHref="/business/dashboard"
        onSaved={(updated) => setShop(updated)}
      />
    </div>
  );
}
