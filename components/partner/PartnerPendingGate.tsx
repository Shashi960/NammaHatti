'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldAlert, Check, Bell, HelpCircle, ArrowRight } from 'lucide-react';

interface ChecklistItem {
  key: string;
  label: string;
  complete: boolean;
}

export function PartnerPendingGate({
  status,
  decisionReason,
  additionalInfoRequest,
  checklist,
  profile,
}: {
  status: string;
  decisionReason?: string;
  additionalInfoRequest?: string;
  checklist?: { ready: boolean; items: ChecklistItem[] } | null;
  profile?: any;
}) {
  const cleanStatus = status || 'DRAFT';
  const isSuspended = cleanStatus === 'SUSPENDED';
  const isRejected = cleanStatus === 'REJECTED';

  return (
    <div
      data-testid="partner-pending-gate"
      className="mx-auto max-w-4xl p-4 sm:p-8 space-y-6"
    >
      <div
        className={`rounded-2xl border p-6 space-y-4 ${
          isSuspended || isRejected
            ? 'border-rose-300 bg-rose-50/80'
            : 'border-amber-300 bg-amber-50/90'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert
              className={`h-6 w-6 shrink-0 mt-0.5 ${
                isSuspended || isRejected ? 'text-rose-700' : 'text-amber-700'
              }`}
            />
            <div className="space-y-1.5 text-xs">
              <h1 className="text-lg font-extrabold text-slate-900">
                Delivery Partner Status: {cleanStatus.replace(/_/g, ' ')}
              </h1>
              <p className="text-slate-700 leading-relaxed">
                {isSuspended
                  ? 'Your delivery partner privileges are currently suspended. Historical delivery and earnings records remain preserved while any active parcels are reviewed by support.'
                  : isRejected
                  ? 'Your delivery partner application was declined. Review the administrator note below, update your details if eligible, and resubmit.'
                  : 'Delivery operations (declaring trips, viewing customer orders, accessing delivery addresses, and accepting route pools) become available only after administrator approval and manual identity, contact, age 18+, and residential locality checks.'}
              </p>
              {additionalInfoRequest && (
                <div className="rounded-lg bg-white border border-amber-300 p-3 text-amber-950 font-semibold">
                  Additional Information Requested: {additionalInfoRequest}
                </div>
              )}
              {decisionReason && !additionalInfoRequest && (
                <div className="rounded-lg bg-white border border-slate-200 p-3 text-slate-800 font-semibold">
                  Reviewer Note: {decisionReason}
                </div>
              )}
            </div>
          </div>

          <Link
            href="/partner/verification"
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#ea580c] px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-orange-700 shrink-0"
          >
            <span>Open Application & Checklist</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Manual Pilot Verification Milestones */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-[11px]">
          <div className="rounded-xl bg-white border border-slate-200 p-2.5">
            <span className="text-slate-500 block">Manual Identity</span>
            <strong className={profile?.identityChecked ? 'text-emerald-700' : 'text-amber-700'}>
              {profile?.identityChecked
                ? `Checked (${profile.identityCheckMethod})`
                : 'Pending Admin Check'}
            </strong>
          </div>
          <div className="rounded-xl bg-white border border-slate-200 p-2.5">
            <span className="text-slate-500 block">Manual Contact</span>
            <strong className={profile?.contactVerified ? 'text-emerald-700' : 'text-amber-700'}>
              {profile?.contactVerified
                ? `Verified (${profile.contactVerificationMethod})`
                : 'Pending Call/Visit'}
            </strong>
          </div>
          <div className="rounded-xl bg-white border border-slate-200 p-2.5">
            <span className="text-slate-500 block">Age 18+ Check</span>
            <strong className={profile?.age18PlusConfirmed ? 'text-emerald-700' : 'text-amber-700'}>
              {profile?.age18PlusConfirmed ? 'Confirmed 18+' : 'Pending Admin Check'}
            </strong>
          </div>
          <div className="rounded-xl bg-white border border-slate-200 p-2.5">
            <span className="text-slate-500 block">Agreement Consent</span>
            <strong className={profile?.consentAcceptedAt ? 'text-emerald-700' : 'text-amber-700'}>
              {profile?.consentAcceptedAt ? 'Accepted (Draft)' : 'Required on Submit'}
            </strong>
          </div>
        </div>
      </div>

      {checklist && Array.isArray(checklist.items) && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Application Completion Checklist</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {checklist.items.map((item) => (
              <div
                key={item.key}
                className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
              >
                <span
                  className={`h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                    item.complete
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {item.complete ? <Check className="h-3 w-3" /> : '!'}
                </span>
                <span className="font-medium text-slate-800">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3 text-xs">
        <Link
          href="/notifications"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Bell className="h-3.5 w-3.5" />
          <span>View Notifications</span>
        </Link>
        <Link
          href="/partner/support"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          <span>Partner Support</span>
        </Link>
      </div>
    </div>
  );
}
