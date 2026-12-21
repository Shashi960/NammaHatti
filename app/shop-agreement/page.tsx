import React from 'react';
import Link from 'next/link';

export default function DraftShopAgreementPage() {
  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || 'WayBasket';
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 font-semibold">
        DRAFT PLACEHOLDER — REQUIRES LEGAL REVIEW: This merchant onboarding agreement is a draft placeholder pending legal counsel approval prior to public shop registration.
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4 text-sm text-slate-700">
        <h1 className="text-2xl font-extrabold text-slate-900">{brandName} Shop Agreement (Draft)</h1>
        <p className="text-xs text-slate-500">Version: DRAFT-2026-12</p>
        <p>
          1. <strong>Independent Store Verification:</strong> Each submitted store begins in DRAFT until submitted for verification and must receive independent admin approval before appearing in public search or receiving customer orders.
        </p>
        <p>
          2. <strong>Profile Changes:</strong> Sensitive changes to an approved store&apos;s name, category, address, verified phone, or coordinates undergo admin re-review while previously approved details remain live.
        </p>
        <p>
          3. <strong>Accurate Pricing & Fulfilment:</strong> Shops must maintain accurate stock, weight, and lawful item availability, and fulfil confirmed orders within agreed hours.
        </p>
        <div className="pt-4 border-t border-slate-100 flex gap-4 text-xs font-semibold text-[#0f766e]">
          <Link href="/terms" className="hover:underline">Draft Terms</Link>
          <Link href="/privacy" className="hover:underline">Draft Privacy Policy</Link>
          <Link href="/business/stores" className="hover:underline">Back to Business Stores</Link>
        </div>
      </div>
    </div>
  );
}
