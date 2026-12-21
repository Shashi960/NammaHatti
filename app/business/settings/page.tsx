'use client';

import React from 'react';
import Link from 'next/link';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { ShopProfileForm } from '@/components/shop/ShopProfileForm';
import { Store, Settings as SettingsIcon } from 'lucide-react';

export default function BusinessSettingsPage() {
  const { selectedStore, refreshStores } = useBusinessStore();

  if (!selectedStore) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <Store className="mx-auto h-10 w-10 text-[#0f766e]" />
        <p className="text-sm font-bold text-slate-900">No Store Profile Registered Yet</p>
        <Link
          href="/business/stores/new"
          className="inline-block rounded-full bg-[#0f766e] px-5 py-2 text-xs font-bold text-white"
        >
          Add New Store
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-teal-50 text-[#0f766e] flex items-center justify-center">
          <SettingsIcon className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Settings — {selectedStore.businessName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure operating hours, minimum order amounts, contact details, and photos.
          </p>
        </div>
      </div>
      <ShopProfileForm
        key={selectedStore._id}
        mode="edit"
        initialShop={selectedStore}
        backHref="/business/dashboard"
        onSaved={() => {
          void refreshStores();
        }}
      />
    </div>
  );
}
