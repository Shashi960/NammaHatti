'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ShopMap } from '@/components/maps/ShopMap';
import {
  ShieldCheck,
  Loader2,
  Search,
  Phone,
  AlertTriangle,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  PauseCircle,
  RotateCcw,
  FileWarning,
  Eye,
} from 'lucide-react';

export default function AdminVerificationPage() {
  const [shops, setShops] = useState<any[]>([]);
  const [travellers, setTravellers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('PENDING_VERIFICATION');
  const [pendingChangesOnly, setPendingChangesOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<'newest' | 'oldest' | 'attempts'>('newest');
  const [selectedShop, setSelectedShop] = useState<any | null>(null);

  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadQueue = useCallback(async () => {
    try {
      setLoading(true);
      const q = new URLSearchParams();
      if (statusFilter !== 'all') q.set('status', statusFilter);
      if (pendingChangesOnly) q.set('pendingChangesOnly', 'true');
      if (search.trim()) q.set('search', search.trim());
      q.set('sort', sortMode);

      const [sRes, tRes] = await Promise.all([
        fetch(`/api/admin/shops?${q.toString()}`),
        fetch('/api/admin/travellers'),
      ]);
      const [sData, tData] = await Promise.all([sRes.json(), tRes.json()]);
      if (sData.shops) {
        setShops(sData.shops);
        if (selectedShop) {
          const updatedSelected = sData.shops.find((s: any) => s._id === selectedShop._id);
          if (updatedSelected) setSelectedShop(updatedSelected);
        } else if (sData.shops.length > 0) {
          setSelectedShop(sData.shops[0]);
        }
      }
      if (tData.travellers) {
        setTravellers(
          tData.travellers.filter(
            (t: any) =>
              t.kyc?.status === 'PENDING' ||
              t.locality?.pendingChange?.status === 'PENDING_VERIFICATION'
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, pendingChangesOnly, search, sortMode, selectedShop]);

  useEffect(() => {
    void loadQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, pendingChangesOnly, sortMode]);

  const handleShopTransition = async (shop: any, status: string) => {
    setErrMsg('');
    setMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/verify-shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: shop._id,
          status,
          reason: reason.trim(),
          expectedReviewVersion: shop.reviewVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || 'Failed to update store verification');
      } else {
        setMsg(
          `Store "${shop.businessName}" moved to ${status}.${
            data.flaggedActiveOrders
              ? ` (${data.flaggedActiveOrders} active orders flagged for resolution)`
              : ''
          }`
        );
        setReason('');
        setSelectedShop(data.shop);
        await loadQueue();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyContact = async (shop: any, method: 'PHONE_CALL' | 'IN_PERSON_VISIT') => {
    setErrMsg('');
    setMsg('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/shops/${shop._id}/verify-contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method,
          note: reason.trim() || `Verified manually via ${method}`,
          expectedReviewVersion: shop.reviewVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || 'Contact verification failed');
      } else {
        setMsg(`Manual contact verification recorded (${method}).`);
        setSelectedShop(data.shop);
        await loadQueue();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePendingChangesDecision = async (shop: any, decision: 'APPROVE' | 'REJECT') => {
    setErrMsg('');
    setMsg('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/shops/${shop._id}/pending-changes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          reason: reason.trim(),
          expectedReviewVersion: shop.reviewVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || 'Failed to process pending changes');
      } else {
        setMsg(`Pending changes ${decision === 'APPROVE' ? 'approved and published' : 'rejected'}.`);
        setReason('');
        setSelectedShop(data.shop);
        await loadQueue();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const verifyTraveller = async (partnerId: string, status: 'VERIFIED' | 'REJECTED') => {
    const res = await fetch('/api/admin/verify-traveller', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partnerId, status }),
    });
    if (res.ok) {
      setMsg(`Commuter marked ${status}.`);
      await loadQueue();
    }
  };

  const STATUS_TABS = [
    { key: 'PENDING_VERIFICATION', label: 'Pending' },
    { key: 'UNDER_REVIEW', label: 'Under Review' },
    { key: 'ADDITIONAL_INFORMATION_REQUIRED', label: 'Info Required' },
    { key: 'VERIFIED', label: 'Approved' },
    { key: 'REJECTED', label: 'Rejected' },
    { key: 'SUSPENDED', label: 'Suspended' },
    { key: 'DRAFT', label: 'Drafts' },
    { key: 'all', label: 'All Stores' },
  ];

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-[#0f766e]" />
            <span>Shop Verification Workspace</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Review applications, staged profile changes, manual phone checks, and non-conclusive risk indicators.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setPendingChangesOnly((v) => !v);
            if (!pendingChangesOnly) setStatusFilter('VERIFIED');
          }}
          className={`rounded-full px-4 py-1.5 text-xs font-bold border ${
            pendingChangesOnly
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
        >
          {pendingChangesOnly ? 'Showing: Pending Profile Changes' : 'Filter: Pending Profile Changes'}
        </button>
      </div>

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

      {/* Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setPendingChangesOnly(false);
                setStatusFilter(t.key);
                setSelectedShop(null);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === t.key && !pendingChangesOnly
                  ? 'bg-[#0f766e] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void loadQueue()}
              placeholder="Search business name, owner, category, or city..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as any)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="attempts">Most Attempts</option>
          </select>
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
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Application List */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm overflow-hidden">
            {shops.map((s) => {
              const isSelected = selectedShop?._id === s._id;
              return (
                <button
                  key={s._id}
                  type="button"
                  onClick={() => setSelectedShop(s)}
                  className={`w-full text-left p-4 space-y-1 transition-colors ${
                    isSelected ? 'bg-teal-50/70 border-l-4 border-l-[#0f766e]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900 truncate">{s.businessName}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 shrink-0">
                      {s.verificationStatus}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {s.contactName} · {s.category} · {s.location?.city}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[10px]">
                    {s.contactVerified ? (
                      <span className="text-emerald-700 font-semibold">Contact Verified ✓</span>
                    ) : (
                      <span className="text-amber-700 font-semibold">Phone Unverified</span>
                    )}
                    {s.pendingChanges?.status === 'PENDING_REVIEW' && (
                      <span className="rounded bg-blue-100 text-blue-800 px-1.5 py-0.5 font-bold">
                        Profile Changes Pending
                      </span>
                    )}
                    {(s.riskIndicators || []).length > 0 && (
                      <span className="rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 font-bold">
                        {s.riskIndicators.length} Review Signal(s)
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
            {shops.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                No stores match this filter.
              </div>
            )}
          </div>

          {/* Detailed Review Inspector */}
          <div className="lg:col-span-7">
            {selectedShop ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-[11px] font-mono text-slate-400">ID: {selectedShop._id}</p>
                    <h2 className="text-xl font-extrabold text-slate-900">{selectedShop.businessName}</h2>
                    <p className="text-slate-500">
                      Owner: <strong>{selectedShop.contactName}</strong> · Email: {selectedShop.email} · v{selectedShop.reviewVersion ?? 0}
                    </p>
                  </div>
                  <span className="rounded-full bg-teal-50 border border-teal-200 px-3 py-1 font-bold text-[#0f766e]">
                    {selectedShop.verificationStatus}
                  </span>
                </div>

                {/* Risk Indicators (Non-conclusive) */}
                {(selectedShop.riskIndicators || []).length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2">
                    <p className="font-bold text-amber-950 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-amber-700" />
                      <span>Non-Conclusive Review Signals (Human Verification Required)</span>
                    </p>
                    <div className="space-y-1">
                      {selectedShop.riskIndicators.map((ri: any, idx: number) => (
                        <p key={`${ri.code}-${idx}`} className="text-amber-900">
                          <strong>{ri.label}:</strong> {ri.detail}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {/* Pending Profile Changes Diff */}
                {selectedShop.pendingChanges?.status === 'PENDING_REVIEW' && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-3">
                    <p className="font-bold text-blue-950">Proposed Sensitive Profile Changes</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white rounded-lg p-3 border border-blue-100">
                      {Object.entries(selectedShop.pendingChanges.proposedFields || {}).map(([k, v]: any) => (
                        <div key={k}>
                          <p className="font-bold text-slate-700">{k}</p>
                          <p className="text-slate-500">
                            Current: {k === 'location' ? selectedShop.location?.formattedAddress : String(selectedShop[k] || '—')}
                          </p>
                          <p className="text-blue-800 font-semibold">
                            Proposed: {k === 'location' ? v?.formattedAddress : String(v)}
                          </p>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handlePendingChangesDecision(selectedShop, 'APPROVE')}
                        className="rounded-full bg-emerald-600 px-4 py-1.5 font-bold text-white"
                      >
                        Approve Profile Changes
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handlePendingChangesDecision(selectedShop, 'REJECT')}
                        className="rounded-full border border-rose-300 bg-rose-50 px-4 py-1.5 font-bold text-rose-700"
                      >
                        Reject Changes (Require Reason)
                      </button>
                    </div>
                  </div>
                )}

                {/* Manual Phone Verification */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-[#0f766e]" />
                      <span>{selectedShop.phone}</span>
                      {selectedShop.contactVerified ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Verified ({selectedShop.contactVerificationMethod})
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Unverified Contact
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Admin verifies store phone manually via call or store visit (no SMS OTP required).
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleVerifyContact(selectedShop, 'PHONE_CALL')}
                      className="rounded-full border border-[#0f766e] bg-white px-3 py-1 font-bold text-[#0f766e] hover:bg-teal-50"
                    >
                      Mark Call Verified
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleVerifyContact(selectedShop, 'IN_PERSON_VISIT')}
                      className="rounded-full border border-slate-300 bg-white px-3 py-1 font-bold text-slate-700 hover:bg-slate-100"
                    >
                      Mark Visit Verified
                    </button>
                  </div>
                </div>

                {/* Details + Map */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5 text-slate-700">
                    <p><MapPin className="inline h-3.5 w-3.5 text-[#0f766e]" /> {selectedShop.address} ({selectedShop.location?.city})</p>
                    <p><Clock className="inline h-3.5 w-3.5 text-slate-400" /> Hours: {selectedShop.openingTime} – {selectedShop.closingTime}</p>
                    <p>Registration Ref: {selectedShop.businessRegistrationNumber || 'None provided (optional)'}</p>
                    <p>Registered: {new Date(selectedShop.createdAt).toLocaleString()}</p>
                    <p>Active Orders: <strong>{selectedShop.activeOrderCount ?? 0}</strong></p>
                  </div>
                  <div className="h-44 rounded-xl overflow-hidden border border-slate-200">
                    <ShopMap shops={[selectedShop]} height="176px" />
                  </div>
                </div>

                {/* Photos & Evidence */}
                {(selectedShop.images?.length > 0 || selectedShop.verificationEvidenceImages?.length > 0) && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    {selectedShop.images?.length > 0 && (
                      <div>
                        <p className="font-bold text-slate-800 mb-1">Shopfront Photos</p>
                        <div className="flex flex-wrap gap-2">
                          {selectedShop.images.map((u: string) => (
                            <img key={u} src={u} alt="Shopfront" className="h-16 w-20 rounded border object-cover" />
                          ))}
                        </div>
                      </div>
                    )}
                    {selectedShop.verificationEvidenceImages?.length > 0 && (
                      <div>
                        <p className="font-bold text-slate-800 mb-1">Private Supporting Evidence (Admin Only)</p>
                        <div className="flex flex-wrap gap-2">
                          {selectedShop.verificationEvidenceImages.map((u: string, i: number) => (
                            <a key={u} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-semibold text-[#0f766e]">
                              <Eye className="h-3.5 w-3.5" /> Evidence #{i + 1}
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Decision Reason & Actions */}
                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <label className="block font-bold text-slate-800">
                    Decision Reason / Additional Information Request
                  </label>
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Required when rejecting, requesting additional info, suspending, or restoring a suspended store..."
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleShopTransition(selectedShop, 'UNDER_REVIEW')}
                      className="rounded-full border border-slate-300 bg-white px-4 py-1.5 font-bold text-slate-800 hover:bg-slate-50"
                    >
                      Mark Under Review
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleShopTransition(selectedShop, 'ADDITIONAL_INFORMATION_REQUIRED')}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-4 py-1.5 font-bold text-white"
                    >
                      <FileWarning className="h-3.5 w-3.5" /> Request Info
                    </button>
                    {selectedShop.verificationStatus !== 'VERIFIED' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleShopTransition(selectedShop, 'VERIFIED')}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-4 py-1.5 font-bold text-white"
                      >
                        {selectedShop.verificationStatus === 'SUSPENDED' ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" /> Restore Approved Shop
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve Shop
                          </>
                        )}
                      </button>
                    )}
                    {selectedShop.verificationStatus !== 'VERIFIED' && selectedShop.verificationStatus !== 'SUSPENDED' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleShopTransition(selectedShop, 'REJECTED')}
                        className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-4 py-1.5 font-bold text-rose-700"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    )}
                    {['PENDING_VERIFICATION', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'VERIFIED'].includes(
                      selectedShop.verificationStatus
                    ) && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleShopTransition(selectedShop, 'SUSPENDED')}
                        className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-4 py-1.5 font-bold text-white"
                      >
                        <PauseCircle className="h-3.5 w-3.5" /> Suspend Shop
                      </button>
                    )}
                  </div>
                </div>

                {/* History */}
                {Array.isArray(selectedShop.verificationHistory) && selectedShop.verificationHistory.length > 0 && (
                  <div className="border-t border-slate-100 pt-3 space-y-1.5">
                    <p className="font-bold text-slate-800">Verification History</p>
                    <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-slate-600">
                      {[...selectedShop.verificationHistory].reverse().map((h: any, idx: number) => (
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
                Select a store application on the left to inspect registration details, risk indicators, and verification controls.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Existing Partner KYC Queue (Stage B expands full partner verification) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Commuter KYC Queue ({travellers.length}) — Expanded Partner Workspace arrives in Stage B
        </h2>
        {travellers.map((t) => (
          <div key={t.user._id} className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
            <div>
              <p className="font-bold text-slate-900">{t.user.name}</p>
              <p className="text-slate-500">KYC Status: {t.kyc?.status || 'PENDING'}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void verifyTraveller(t.user._id, 'VERIFIED')}
                className="rounded bg-emerald-600 px-3 py-1 font-bold text-white"
              >
                Approve KYC
              </button>
              <button
                type="button"
                onClick={() => void verifyTraveller(t.user._id, 'REJECTED')}
                className="rounded border border-rose-300 bg-rose-50 px-3 py-1 font-semibold text-rose-700"
              >
                Reject KYC
              </button>
            </div>
          </div>
        ))}
        {travellers.length === 0 && (
          <p className="text-xs text-slate-400">No pending partner KYC items.</p>
        )}
      </section>
    </div>
  );
}
