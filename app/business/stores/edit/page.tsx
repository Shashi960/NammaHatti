'use client';

import React from 'react';
import Link from 'next/link';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { ShopProfileForm } from '@/components/shop/ShopProfileForm';
import { Pencil, Store, ArrowLeft } from 'lucide-react';

export default function EditStorePage() {
  const { selectedStore, refreshStores } = useBusinessStore();

  if (!selectedStore) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <Store className="mx-auto h-10 w-10 text-[#0f766e]" />
        <p className="text-sm font-bold text-slate-900">No Store Selected</p>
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
      <div>
        <Link
          href="/business/stores"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#0f766e] mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to My Stores</span>
        </Link>
        <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
          <div className="h-10 w-10 rounded-xl bg-teal-50 text-[#0f766e] flex items-center justify-center">
            <Pencil className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Edit Store: {selectedStore.businessName}
            </h1>
            <p className="text-xs text-slate-500">
              Status: <strong>{selectedStore.verificationStatus}</strong> · Update operational
              settings, photos, or pending registration fields.
            </p>
          </div>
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
