import React from 'react';
import Link from 'next/link';

export default function DraftPrivacyPage() {
  const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || 'NammaPete';
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 font-semibold">
        DRAFT PLACEHOLDER — REQUIRES LEGAL REVIEW: This privacy notice is a draft pilot placeholder and must be reviewed and finalized by legal counsel before public launch.
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4 text-sm text-slate-700">
        <h1 className="text-2xl font-extrabold text-slate-900">{brandName} Privacy Policy (Draft)</h1>
        <p className="text-xs text-slate-500">Version: DRAFT-2026-12</p>
        <p>
          1. <strong>Data Minimization:</strong> {brandName} does not store raw Aadhaar numbers, licence numbers, or unnecessary identity-document images. Delivery partners retain only coarse verified locality centroids and verification status metadata.
        </p>
        <p>
          2. <strong>Order Privacy:</strong> Shops receive order items, weights, and customer destination locality names only—never customer phone numbers or exact residential street addresses.
        </p>
        <p>
          3. <strong>Security & Audit Logs:</strong> Administrative actions and consent records are preserved in append-only logs without storing passwords, PINs, or payment secrets.
        </p>
        <div className="pt-4 border-t border-slate-100 flex gap-4 text-xs font-semibold text-[#0f766e]">
          <Link href="/terms" className="hover:underline">Draft Terms</Link>
          <Link href="/shop-agreement" className="hover:underline">Draft Shop Agreement</Link>
          <Link href="/register" className="hover:underline">Back to Register</Link>
        </div>
      </div>
    </div>
  );
}
