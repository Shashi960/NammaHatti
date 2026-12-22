import React from 'react';
import Link from 'next/link';

export default function DraftTermsPage() {
  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || 'NammaPete';
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 font-semibold">
        DRAFT PLACEHOLDER — REQUIRES LEGAL REVIEW: This document is a draft terms-of-service template prepared for controlled pilot testing and must be reviewed by qualified legal counsel before public launch.
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4 text-sm text-slate-700">
        <h1 className="text-2xl font-extrabold text-slate-900">{brandName} Terms of Service (Draft)</h1>
        <p className="text-xs text-slate-500">Version: DRAFT-2026-12</p>
        <p>
          1. <strong>Platform Role:</strong> {brandName} connects local neighbourhood customers, independent local shops, and verified everyday commuters. Merchants remain responsible for product quality, lawful pricing, and statutory compliance.
        </p>
        <p>
          2. <strong>Verification:</strong> Store or partner verification reflects administrative checklist checks conducted for marketplace operations and does not constitute a government certification or guarantee.
        </p>
        <p>
          3. <strong>Account Integrity:</strong> Accounts providing inaccurate details or engaging in policy violations may be suspended while active orders are resolved cleanly.
        </p>
        <div className="pt-4 border-t border-slate-100 flex gap-4 text-xs font-semibold text-[#0f766e]">
          <Link href="/privacy" className="hover:underline">Draft Privacy Policy</Link>
          <Link href="/shop-agreement" className="hover:underline">Draft Shop Agreement</Link>
          <Link href="/register" className="hover:underline">Back to Register</Link>
        </div>
      </div>
    </div>
  );
}
