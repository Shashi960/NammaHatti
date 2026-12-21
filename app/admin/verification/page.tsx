'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck, Loader2 } from 'lucide-react';

export default function AdminVerificationPage() {
  const [shops, setShops] = useState<any[]>([]);
  const [travellers, setTravellers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const loadQueue = async () => {
    try {
      setLoading(true);
      const [sRes, tRes] = await Promise.all([
        fetch('/api/admin/shops?status=PENDING'),
        fetch('/api/admin/travellers'),
      ]);
      const [sData, tData] = await Promise.all([sRes.json(), tRes.json()]);
      if (sData.shops) setShops(sData.shops);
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
  };

  useEffect(() => {
    void loadQueue();
  }, []);

  const verifyShop = async (shopId: string, status: 'VERIFIED' | 'REJECTED') => {
    const res = await fetch('/api/admin/verify-shop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shopId, status }),
    });
    if (res.ok) {
      setMsg(`Shop marked ${status}.`);
      await loadQueue();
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

  const approveLocality = async (t: any, decision: 'APPROVED' | 'REJECTED') => {
    const pending = t.locality?.pendingChange;
    if (!pending) return;
    const res = await fetch('/api/admin/update-locality', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        partnerId: t.user._id,
        decision,
        localityName: pending.localityName,
        city: pending.city,
        latitude: pending.centroid.latitude,
        longitude: pending.centroid.longitude,
        radiusKm: pending.radiusKm,
      }),
    });
    if (res.ok) {
      setMsg(`Locality request ${decision}.`);
      await loadQueue();
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-[#0f766e]" />
          <span>Verification Queue</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Approve or reject pending shops, partner KYC, and partner locality changes.
        </p>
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Pending Shops ({shops.length})</h2>
            {shops.map((s) => (
              <div key={s._id} className="rounded-xl border border-slate-200 p-3.5 space-y-2 text-xs">
                <p className="font-bold text-slate-900">{s.businessName} ({s.category})</p>
                <p className="text-slate-500">{s.address}, {s.location?.city}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => void verifyShop(s._id, 'VERIFIED')} className="rounded bg-emerald-600 px-3 py-1 font-bold text-white">Approve</button>
                  <button type="button" onClick={() => void verifyShop(s._id, 'REJECTED')} className="rounded bg-rose-50 px-3 py-1 font-semibold text-rose-700">Reject</button>
                </div>
              </div>
            ))}
            {shops.length === 0 && <p className="text-xs text-slate-400">No pending shops.</p>}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Pending Commuters & Localities ({travellers.length})</h2>
            {travellers.map((t) => (
              <div key={t.user._id} className="rounded-xl border border-slate-200 p-3.5 space-y-2 text-xs">
                <p className="font-bold text-slate-900">{t.user.name} · KYC: {t.kyc?.status}</p>
                {t.kyc?.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => void verifyTraveller(t.user._id, 'VERIFIED')} className="rounded bg-emerald-600 px-3 py-1 font-bold text-white">Approve KYC</button>
                    <button type="button" onClick={() => void verifyTraveller(t.user._id, 'REJECTED')} className="rounded bg-rose-50 px-3 py-1 font-semibold text-rose-700">Reject KYC</button>
                  </div>
                )}
                {t.locality?.pendingChange?.status === 'PENDING_VERIFICATION' && (
                  <div className="rounded bg-amber-50 p-2 space-y-1">
                    <p className="font-semibold text-amber-900">
                      Locality Change Request: {t.locality.pendingChange.localityName}, {t.locality.pendingChange.city} ({t.locality.pendingChange.radiusKm} km)
                    </p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void approveLocality(t, 'APPROVED')} className="rounded bg-emerald-600 px-3 py-1 font-bold text-white">Approve Locality</button>
                      <button type="button" onClick={() => void approveLocality(t, 'REJECTED')} className="rounded bg-rose-50 px-3 py-1 font-semibold text-rose-700">Reject</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            {travellers.length === 0 && <p className="text-xs text-slate-400">No pending commuter approvals.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
