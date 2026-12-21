'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { GoogleMap } from '@/components/maps/GoogleMap';
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Loader2,
  MapPin,
  PauseCircle,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  Truck,
  XCircle,
  Eye,
} from 'lucide-react';

const PARTNER_TABS = [
  { key: 'PENDING_VERIFICATION', label: 'Pending' },
  { key: 'UNDER_REVIEW', label: 'Under Review' },
  { key: 'ADDITIONAL_INFORMATION_REQUIRED', label: 'Info Required' },
  { key: 'VERIFIED', label: 'Verified Partners' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'SUSPENDED', label: 'Suspended' },
  { key: 'DRAFT', label: 'Drafts' },
  { key: 'ALL', label: 'All Partners' },
];

export function AdminPartnerVerificationTab() {
  const [partners, setPartners] = useState<any[]>([]);
  const [selected, setSelected] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState('PENDING_VERIFICATION');
  const [localityPendingOnly, setLocalityPendingOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const loadQueue = useCallback(async () => {
    try {
      setLoading(true);
      const q = new URLSearchParams();
      if (statusFilter !== 'ALL') q.set('status', statusFilter);
      if (localityPendingOnly) q.set('localityPending', 'true');
      if (search.trim()) q.set('q', search.trim());

      const res = await fetch(`/api/admin/travellers?${q.toString()}`);
      const data = await res.json();
      if (Array.isArray(data.travellers)) {
        setPartners(data.travellers);
        if (selected) {
          const updated = data.travellers.find((x: any) => x.user?._id === selected.user?._id);
          if (updated) setSelected(updated);
          else setSelected(data.travellers[0] || null);
        } else {
          setSelected(data.travellers[0] || null);
        }
      }
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, localityPendingOnly]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const recordCheck = async (partnerId: string, reviewVersion: number, patch: Record<string, any>) => {
    setErrMsg('');
    setMsg('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/partners/${partnerId}/verify-checks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...patch,
          expectedReviewVersion: reviewVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || 'Failed to save manual verification check');
      } else {
        setMsg('Manual verification check saved cleanly.');
        await loadQueue();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransition = async (item: any, nextStatus: string) => {
    setErrMsg('');
    setMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/verify-traveller', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerId: item.user._id,
          status: nextStatus,
          reason: reason.trim(),
          expectedReviewVersion: item.profile?.reviewVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || 'Failed to update partner verification status');
      } else {
        setMsg(
          `Partner "${item.profile?.fullName || item.user.name}" moved to ${nextStatus}.${
            data.flaggedActiveOrders || data.flaggedActivePools
              ? ` (Flagged ${data.flaggedActiveOrders || 0} orders / ${data.flaggedActivePools || 0} pools for resolution)`
              : ''
          }`
        );
        setReason('');
        await loadQueue();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLocalityDecision = async (item: any, decision: 'APPROVE_PENDING' | 'REJECT') => {
    setErrMsg('');
    setMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/update-locality', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerId: item.user._id,
          decision,
          reason: reason.trim() || (decision === 'APPROVE_PENDING' ? 'Approved locality change' : ''),
          expectedReviewVersion: item.locality?.reviewVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || 'Failed to update locality request');
      } else {
        setMsg(`Locality request ${decision === 'APPROVE_PENDING' ? 'approved' : 'declined'}.`);
        setReason('');
        await loadQueue();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveSuspended = async (
    item: any,
    action: 'UNASSIGN_FOR_REASSIGNMENT' | 'INITIATE_RETURN'
  ) => {
    setErrMsg('');
    setMsg('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/partners/${item.user._id}/resolve-active`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          reason: reason.trim() || `Controlled resolution (${action}) by admin`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || 'Failed to resolve flagged deliveries');
      } else {
        setMsg(`Resolved ${data.ordersAffected || 0} flagged order(s) / ${data.poolsAffected || 0} pool(s).`);
        setReason('');
        await loadQueue();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-testid="admin-partner-verification-tab" className="space-y-5">
      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
          {errMsg}
        </div>
      )}

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {PARTNER_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setLocalityPendingOnly(false);
                  setStatusFilter(t.key);
                  setSelected(null);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === t.key && !localityPendingOnly
                    ? 'bg-[#ea580c] text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setLocalityPendingOnly((v) => !v);
              if (!localityPendingOnly) setStatusFilter('ALL');
            }}
            className={`rounded-full px-4 py-1.5 text-xs font-bold border ${
              localityPendingOnly
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {localityPendingOnly ? 'Showing: Locality Requests' : 'Filter: Locality Requests'}
          </button>
        </div>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void loadQueue()}
              placeholder="Search applicant name, email, mobile, or locality..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadQueue()}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
          >
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#ea580c]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Partner Queue */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm overflow-hidden">
            {partners.map((item) => {
              const isSelected = selected?.user?._id === item.user?._id;
              const p = item.profile;
              return (
                <button
                  key={item.user._id}
                  type="button"
                  onClick={() => setSelected(item)}
                  className={`w-full text-left p-4 space-y-1 transition-colors ${
                    isSelected ? 'bg-orange-50/70 border-l-4 border-l-[#ea580c]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900 truncate">
                      {p?.fullName || item.user.name}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 shrink-0">
                      {p?.verificationStatus || 'DRAFT'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {p?.vehicleType || 'BICYCLE'} · {item.locality?.localityName || 'No locality'} ({item.locality?.radiusKm || 5} km)
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[10px]">
                    <span className={p?.identityChecked ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                      {p?.identityChecked ? 'Identity ✓' : 'ID Unchecked'}
                    </span>
                    <span>·</span>
                    <span className={p?.contactVerified ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                      {p?.contactVerified ? 'Contact ✓' : 'Phone Unverified'}
                    </span>
                    {item.locality?.pendingChange?.status === 'PENDING_VERIFICATION' && (
                      <span className="rounded bg-blue-100 text-blue-800 px-1.5 py-0.5 font-bold">
                        Locality Change Pending
                      </span>
                    )}
                    {(item.riskIndicators || []).length > 0 && (
                      <span className="rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 font-bold">
                        {item.riskIndicators.length} Signal(s)
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
            {partners.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                No delivery partner applications match this filter.
              </div>
            )}
          </div>

          {/* Detailed Inspector */}
          <div className="lg:col-span-7">
            {selected ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5 text-xs">
                {/* Header + Photo */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="flex items-start gap-3">
                    <div className="h-14 w-14 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                      {selected.profile?.profilePhotoUrl ? (
                        <img
                          src={selected.profile.profilePhotoUrl}
                          alt="Partner"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">No Photo</span>
                      )}
                    </div>
                    <div>
                      <p className="text-[11px] font-mono text-slate-400">ID: {selected.user._id}</p>
                      <h2 className="text-xl font-extrabold text-slate-900">
                        {selected.profile?.fullName || selected.user.name}
                      </h2>
                      <p className="text-slate-500">
                        {selected.profile?.email || selected.user.email} · {selected.profile?.phone || selected.user.phone || 'No phone'} · v{selected.profile?.reviewVersion ?? 0}
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-orange-50 border border-orange-200 px-3 py-1 font-bold text-[#ea580c]">
                    {selected.profile?.verificationStatus || 'DRAFT'}
                  </span>
                </div>

                {/* Non-Conclusive Risk Signals */}
                {(selected.riskIndicators || []).length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-1.5">
                    <p className="font-bold text-amber-950 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-amber-700" />
                      <span>Non-Conclusive Review Signals (Not Automatic Fraud Proof)</span>
                    </p>
                    {selected.riskIndicators.map((ri: any, idx: number) => (
                      <p key={`${ri.code}-${idx}`} className="text-amber-900">
                        <strong>{ri.label}:</strong> {ri.detail}
                      </p>
                    ))}
                  </div>
                )}

                {/* Pilot Manual Verification Checklist Panel */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-[#0f766e]" />
                      <span>Manual Pilot Verification Checks (Not Government-Certified KYC)</span>
                    </p>
                  </div>

                  {/* Manual Identity */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
                    <div>
                      <p className="font-semibold text-slate-800">
                        Identity Check:{' '}
                        <span className={selected.profile?.identityChecked ? 'text-emerald-700' : 'text-amber-700'}>
                          {selected.profile?.identityChecked
                            ? `Checked (${selected.profile.identityCheckMethod})`
                            : 'Not Yet Checked'}
                        </span>
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          void recordCheck(selected.user._id, selected.profile?.reviewVersion ?? 0, {
                            identityChecked: true,
                            identityCheckMethod: 'IN_PERSON',
                          })
                        }
                        className="rounded-full border border-[#0f766e] bg-white px-3 py-1 font-bold text-[#0f766e] hover:bg-teal-50"
                      >
                        Mark In-Person Checked
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          void recordCheck(selected.user._id, selected.profile?.reviewVersion ?? 0, {
                            identityChecked: true,
                            identityCheckMethod: 'VIDEO_CHECK',
                            identityCheckNote: 'Verified via live unrecorded video call',
                          })
                        }
                        className="rounded-full border border-slate-300 bg-white px-3 py-1 font-bold text-slate-700 hover:bg-slate-100"
                      >
                        Mark Live Video Checked
                      </button>
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Video checks are LIVE calls only — never record audio/video or accept uploaded ID screenshots or vehicle plate photos. Reject/fail any partner portrait containing an ID card or number plate.
                  </p>

                  {/* Manual Contact */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
                    <div>
                      <p className="font-semibold text-slate-800 flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5 text-[#0f766e]" />
                        <span>
                          Contact Verification:{' '}
                          <span className={selected.profile?.contactVerified ? 'text-emerald-700' : 'text-amber-700'}>
                            {selected.profile?.contactVerified
                              ? `Verified (${selected.profile.contactVerificationMethod})`
                              : 'Unverified'}
                          </span>
                        </span>
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          void recordCheck(selected.user._id, selected.profile?.reviewVersion ?? 0, {
                            contactVerified: true,
                            contactVerificationMethod: 'PHONE_CALL',
                          })
                        }
                        className="rounded-full border border-[#0f766e] bg-white px-3 py-1 font-bold text-[#0f766e] hover:bg-teal-50"
                      >
                        Mark Call Verified
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          void recordCheck(selected.user._id, selected.profile?.reviewVersion ?? 0, {
                            contactVerified: true,
                            contactVerificationMethod: 'IN_PERSON_VISIT',
                          })
                        }
                        className="rounded-full border border-slate-300 bg-white px-3 py-1 font-bold text-slate-700 hover:bg-slate-100"
                      >
                        Mark Visit Verified
                      </button>
                    </div>
                  </div>

                  {/* Age 18+ & Vehicle */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
                    <div>
                      <p className="font-semibold text-slate-800">
                        Age 18+:{' '}
                        <span className={selected.profile?.age18PlusConfirmed ? 'text-emerald-700' : 'text-amber-700'}>
                          {selected.profile?.age18PlusDeclared ? 'Declared' : 'Undeclared'} /{' '}
                          {selected.profile?.age18PlusConfirmed ? 'Admin Confirmed ✓' : 'Unconfirmed'}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Vehicle: {selected.profile?.vehicleType} · Max {selected.profile?.maxPackageCapacity} pkg / {selected.profile?.maxWeightKg} kg
                        {selected.profile?.requiresLicence &&
                          ` · Licence/Vehicle Checked: ${
                            selected.profile?.drivingLicenceChecked && selected.profile?.vehicleDocsChecked
                              ? 'Yes ✓'
                              : 'Pending'
                          }`}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          void recordCheck(selected.user._id, selected.profile?.reviewVersion ?? 0, {
                            age18PlusConfirmed: true,
                            approveLocality:
                              selected.locality && selected.locality.verificationStatus !== 'ADMIN_APPROVED',
                          })
                        }
                        className="rounded-full border border-emerald-600 bg-white px-3 py-1 font-bold text-emerald-700 hover:bg-emerald-50"
                      >
                        Confirm Age 18+ & Locality
                      </button>
                      {selected.profile?.requiresLicence && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            void recordCheck(selected.user._id, selected.profile?.reviewVersion ?? 0, {
                              drivingLicenceChecked: true,
                              vehicleDocsChecked: true,
                              vehicleCheckNote: 'Manually inspected licence & vehicle eligibility',
                            })
                          }
                          className="rounded-full border border-blue-600 bg-white px-3 py-1 font-bold text-blue-700 hover:bg-blue-50"
                        >
                          Confirm DL & Vehicle Docs
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Details + Locality Map */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5 text-slate-700">
                    <p>
                      <strong>Residential Address:</strong>{' '}
                      {selected.profile?.residentialAddress || 'Not provided'}
                    </p>
                    <p>
                      <MapPin className="inline h-3.5 w-3.5 text-[#ea580c]" />{' '}
                      <strong>Locality:</strong> {selected.locality?.localityName || 'Unset'},{' '}
                      {selected.locality?.city || ''} ({selected.locality?.radiusKm || 5} km ·{' '}
                      {selected.locality?.verificationStatus || 'UNSET'})
                    </p>
                    <p>
                      <Truck className="inline h-3.5 w-3.5 text-slate-400" />{' '}
                      Preferred Areas:{' '}
                      {(selected.profile?.preferredTravelAreas || []).join(', ') || 'None specified'}
                    </p>
                    <p>Applied: {new Date(selected.profile?.createdAt || selected.user.createdAt).toLocaleString()}</p>
                  </div>

                  {selected.locality?.centroid && (
                    <div className="h-44 rounded-xl overflow-hidden border border-slate-200">
                      <GoogleMap
                        center={{
                          lat: selected.locality.centroid.latitude,
                          lng: selected.locality.centroid.longitude,
                        }}
                        markers={[
                          {
                            id: 'partner-loc',
                            latitude: selected.locality.centroid.latitude,
                            longitude: selected.locality.centroid.longitude,
                            title: selected.locality.localityName,
                            label: '📍 Locality Centroid',
                            color: 'route',
                          },
                        ]}
                        interactive={false}
                        height="176px"
                      />
                    </div>
                  )}
                </div>

                {/* Private Supporting Non-ID Evidence */}
                {Array.isArray(selected.profile?.supportingEvidenceUrls) &&
                  selected.profile.supportingEvidenceUrls.length > 0 && (
                    <div className="border-t border-slate-100 pt-3">
                      <p className="font-bold text-slate-800 mb-1">
                        Private Supporting Evidence (Restricted ACL)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {selected.profile.supportingEvidenceUrls.map((u: string, i: number) => (
                          <a
                            key={u}
                            href={u}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-[#0f766e] hover:bg-slate-50"
                          >
                            <Eye className="h-3 w-3" /> Evidence #{i + 1}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Pending Locality Change Review */}
                {selected.locality?.pendingChange?.status === 'PENDING_VERIFICATION' && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-2">
                    <p className="font-bold text-blue-950">Pending Locality Change Request</p>
                    <p className="text-slate-700">
                      Current Approved: <strong>{selected.locality.localityName}</strong> ({selected.locality.city}, {selected.locality.radiusKm} km)
                    </p>
                    <p className="text-blue-900 font-semibold">
                      Proposed: <strong>{selected.locality.pendingChange.localityName}</strong> ({selected.locality.pendingChange.city}, {selected.locality.pendingChange.radiusKm} km)
                    </p>
                    <p className="text-slate-600">Reason: {selected.locality.pendingChange.reason}</p>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleLocalityDecision(selected, 'APPROVE_PENDING')}
                        className="rounded-full bg-emerald-600 px-4 py-1.5 font-bold text-white"
                      >
                        Approve Locality Change
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleLocalityDecision(selected, 'REJECT')}
                        className="rounded-full border border-rose-300 bg-rose-50 px-4 py-1.5 font-bold text-rose-700"
                      >
                        Reject Locality Change
                      </button>
                    </div>
                  </div>
                )}

                {/* Controlled Resolution for Flagged Active Deliveries on Suspended Partners */}
                {(selected.flaggedOrdersCount > 0 || selected.flaggedPoolsCount > 0) && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 space-y-2">
                    <p className="font-bold text-rose-900">
                      Active Deliveries Flagged on Suspended Partner ({selected.flaggedOrdersCount} order(s) · {selected.flaggedPoolsCount} pool(s))
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleResolveSuspended(selected, 'UNASSIGN_FOR_REASSIGNMENT')}
                        className="rounded-full bg-slate-900 px-3.5 py-1.5 font-bold text-white"
                      >
                        Release Unpicked Orders for Reassignment
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleResolveSuspended(selected, 'INITIATE_RETURN')}
                        className="rounded-full border border-rose-400 bg-white px-3.5 py-1.5 font-bold text-rose-700"
                      >
                        Initiate Return for Picked Packages
                      </button>
                    </div>
                  </div>
                )}

                {/* Missing Approval Prerequisites */}
                {selected.profile?.verificationStatus !== 'VERIFIED' &&
                  (selected.approvalReadiness?.missingChecks || []).length > 0 && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-700">
                      <p className="font-bold text-slate-900 mb-1">Remaining Checks Required Before Approval:</p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {selected.approvalReadiness.missingChecks.map((m: string) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                {/* Status Transition Controls */}
                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <label className="block font-bold text-slate-800">
                    Decision Reason / Additional Information Request
                  </label>
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Required when rejecting, requesting info, suspending, restoring a suspended partner, or declining locality changes..."
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleTransition(selected, 'UNDER_REVIEW')}
                      className="rounded-full border border-slate-300 bg-white px-4 py-1.5 font-bold text-slate-800 hover:bg-slate-50"
                    >
                      Mark Under Review
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleTransition(selected, 'ADDITIONAL_INFORMATION_REQUIRED')}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-4 py-1.5 font-bold text-white"
                    >
                      <FileWarning className="h-3.5 w-3.5" /> Request Info
                    </button>
                    {selected.profile?.verificationStatus !== 'VERIFIED' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleTransition(selected, 'VERIFIED')}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-4 py-1.5 font-bold text-white"
                      >
                        {selected.profile?.verificationStatus === 'SUSPENDED' ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" /> Restore Partner
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve Partner
                          </>
                        )}
                      </button>
                    )}
                    {selected.profile?.verificationStatus !== 'VERIFIED' &&
                      selected.profile?.verificationStatus !== 'SUSPENDED' && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleTransition(selected, 'REJECTED')}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-4 py-1.5 font-bold text-rose-700"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      )}
                    {['PENDING_VERIFICATION', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'VERIFIED'].includes(
                      selected.profile?.verificationStatus
                    ) && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleTransition(selected, 'SUSPENDED')}
                        className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-4 py-1.5 font-bold text-white"
                      >
                        <PauseCircle className="h-3.5 w-3.5" /> Suspend Partner
                      </button>
                    )}
                  </div>
                </div>

                {/* History */}
                {Array.isArray(selected.profile?.verificationHistory) &&
                  selected.profile.verificationHistory.length > 0 && (
                    <div className="border-t border-slate-100 pt-3 space-y-1.5">
                      <p className="font-bold text-slate-800">Partner Verification History</p>
                      <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-slate-600">
                        {[...selected.profile.verificationHistory]
                          .reverse()
                          .map((h: any, idx: number) => (
                            <div key={idx} className="flex justify-between gap-2 border-b border-slate-50 pb-1">
                              <span>
                                <strong>{h.status}</strong> — {h.reason || 'Recorded'} ({h.actorEmail || h.actorRole})
                              </span>
                              <span className="text-slate-400 shrink-0">
                                {new Date(h.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-xs text-slate-400">
                Select a delivery partner application on the left to review identity checks, locality map, and verification history.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
