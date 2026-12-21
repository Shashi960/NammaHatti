'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Shop } from '@/types/shop';
import { ShopProfileForm } from '@/components/shop/ShopProfileForm';
import { Store, Loader2 } from 'lucide-react';

export default function BusinessShopDetailsPage() {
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

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-teal-50 text-[#0f766e] flex items-center justify-center">
          <Store className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {shop ? 'Shop Details & Map Pin' : 'Register Your Shop'}
          </h1>
          <p className="text-xs text-slate-500">
            {shop
              ? 'View or update your store details, operating hours, and pickup coordinates.'
              : 'Enter your brick-and-mortar store profile and pin it on the map.'}
          </p>
        </div>
      </div>

      <ShopProfileForm
        mode={shop ? 'edit' : 'create'}
        initialShop={shop}
        backHref="/business/dashboard"
        onSaved={(updated) => setShop(updated)}
      />
    </div>
  );
}
