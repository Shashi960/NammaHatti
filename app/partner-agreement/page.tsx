import React from 'react';
import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

export default function PartnerAgreementPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f766e] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to WayBasket</span>
      </Link>

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-950 space-y-1">
          <p className="font-bold">DRAFT — Delivery Partner Agreement (Version DRAFT-2026-12)</p>
          <p>
            This agreement draft is for pilot evaluation only and must undergo formal legal review
            before public launch.
          </p>
        </div>
      </div>

      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 text-sm text-slate-700 leading-relaxed">
        <h1 className="text-2xl font-extrabold text-slate-900">
          WayBasket Delivery Partner Agreement (Draft)
        </h1>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">1. Applicant & Manual Verification</h2>
          <p>
            Applying for a Delivery Partner account does not grant access to customer orders,
            customer addresses, or route pools until an authorized administrator completes manual
            identity verification (in person or via a LIVE video call only — nothing is recorded or
            stored, and no ID screenshots may be uploaded), manual contact verification, age 18+
            confirmation, residential locality approval (within 5–7 km delivery cap), and vehicle
            eligibility review where legally applicable. Manual review is an operational trust check
            and does not represent government-certified KYC.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">2. Privacy & Data Minimization</h2>
          <p>
            WayBasket minimizes sensitive personal data during pilot operations. You must not submit
            Aadhaar numbers, PAN numbers, driving licence numbers, vehicle registration numbers,
            dates of birth, emergency contacts, vehicle number-plate photos, video recordings, or
            scanned identity documents into forms or upload endpoints. Only a clear profile photograph
            is permitted.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900">3. Delivery Custody & Conduct</h2>
          <p>
            Verified partners may accept only compatible trips and route pools within carrying
            capacity, handle customer packages responsibly, confirm deliveries exclusively using the
            customer&apos;s delivery OTP, and submit locality changes for admin review rather than
            altering approved residential boundaries directly.
          </p>
        </section>
      </article>
    </div>
  );
}
