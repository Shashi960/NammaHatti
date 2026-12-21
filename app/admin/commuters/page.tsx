'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, Loader2, ShieldCheck } from 'lucide-react';

export default function AdminCommutersPage() {
  const [travellers, setTravellers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const loadTravellers = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/travellers');
      const data = await res.json();
      if (data.travellers) setTravellers(data.travellers);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTravellers();
  }, []);

  const handleUserStatus = async (userId: string, status: 'ACTIVE' | 'SUSPENDED') => {
    setMsg('');
    const res = await fetch('/api/admin/users', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, status }),
    });
    if (res.ok) {
      setMsg(`Commuter account status updated to ${status}.`);
      await loadTravellers();
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="h-6 w-6 text-[#0f766e]" />
            <span>Delivery Partners</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            View partner verification progress, residential locality cap, and account standing.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/admin/verification?tab=partners"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#ea580c] px-4 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Partner Verification Workspace</span>
          </Link>
          <span className="text-xs font-bold text-slate-700">{travellers.length} Total</span>
        </div>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-[#0f766e]" />
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
          {travellers.map((t) => (
            <div key={t.user._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-slate-900">{t.profile?.fullName || t.user.name}</span>
                  <span className="rounded bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-[#ea580c]">
                    {t.profile?.verificationStatus || t.kyc?.status || 'DRAFT'}
                  </span>
                  <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0f766e]">
                    Account: {t.user.status}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                    ID: {t.profile?.identityChecked ? 'Checked' : 'Pending'} · Phone: {t.profile?.contactVerified ? 'Verified' : 'Pending'} · 18+: {t.profile?.age18PlusConfirmed ? 'Confirmed' : 'Pending'}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{t.user.email} · {t.profile?.phone || t.user.phone || 'No mobile'}</p>
                {t.locality && (
                  <p className="text-[11px] text-slate-600">
                    Locality: {t.locality.localityName}, {t.locality.city} ({t.locality.radiusKm} km · {t.locality.verificationStatus})
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Link
                  href="/admin/verification?tab=partners"
                  className="rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-[#ea580c]"
                >
                  Review
                </Link>
                {t.user.status === 'ACTIVE' ? (
                  <button
                    type="button"
                    onClick={() => void handleUserStatus(t.user._id, 'SUSPENDED')}
                    className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                  >
                    Suspend Account
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleUserStatus(t.user._id, 'ACTIVE')}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Activate Account
                  </button>
                )}
              </div>
            </div>
          ))}
          {travellers.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-400">No delivery partner applicants registered yet.</div>
          )}
        </div>
      )}
    </div>
  );
}
