'use client';

import React from 'react';
import Link from 'next/link';
import { ShopProfileForm } from '@/components/shop/ShopProfileForm';
import { PlusCircle, ArrowLeft, ShieldAlert } from 'lucide-react';

export default function AddNewStorePage() {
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
            <PlusCircle className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">Add New Store</h1>
            <p className="text-xs text-slate-500">
              Register a new physical store location under your business owner account.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
        <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
        <span>
          Every new store starts in <strong>PENDING verification</strong> independently. You can add draft products immediately while waiting for admin approval, and customers will discover your store once approved.
        </span>
      </div>

      <ShopProfileForm mode="create" initialShop={null} backHref="/business/stores" />
    </div>
  );
}
