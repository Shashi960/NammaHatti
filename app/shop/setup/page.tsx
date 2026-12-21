'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Shop } from '@/types/shop';
import { ShopProfileForm } from '@/components/shop/ShopProfileForm';
import { Store, Loader2 } from 'lucide-react';

export default function ShopSetupPage() {
  const { user, loading: authLoading } = useAuth();
  const [existingShop, setExistingShop] = useState<Shop | null>(null);
  const [checkingExisting, setCheckingExisting] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== 'SHOP') {
      setCheckingExisting(false);
      return;
    }

    fetch('/api/shops?mine=true')
      .then((r) => r.json())
      .then((d) => {
        if (d.shops?.[0]) {
          setExistingShop(d.shops[0]);
        }
      })
      .catch(() => {})
      .finally(() => setCheckingExisting(false));
  }, [authLoading, user]);

  if (authLoading || checkingExisting) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#0f766e]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="text-center space-y-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0f766e] text-white shadow-md">
          <Store className="h-6 w-6" />
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
          {existingShop ? 'Update Your Shop Details' : 'Register Your Local Business'}
        </h1>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          {existingShop
            ? 'Your store is already registered. Update any details or map pin below.'
            : 'Take your brick-and-mortar storefront online. Orders will be collected by verified route travellers.'}
        </p>
      </div>

      <ShopProfileForm
        mode={existingShop ? 'edit' : 'create'}
        initialShop={existingShop}
        onSaved={(updated) => setExistingShop(updated)}
      />
    </div>
  );
}
