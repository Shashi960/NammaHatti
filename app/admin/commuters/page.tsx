'use client';

import React, { useEffect, useState } from 'react';
import { Users, Loader2 } from 'lucide-react';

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
      setMsg(`Commuter status updated to ${status}.`);
      await loadTravellers();
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="h-6 w-6 text-[#0f766e]" />
            <span>Commuter Delivery Partners</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">View registered commuters, KYC status, locality radius, and account standing.</p>
        </div>
        <span className="text-xs font-bold text-slate-700">{travellers.length} Total</span>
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
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-slate-900">{t.user.name}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
                    KYC: {t.kyc?.status || 'PENDING'}
                  </span>
                  <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0f766e]">
                    Account: {t.user.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{t.user.email} · {t.user.phone}</p>
                {t.locality && (
                  <p className="text-[11px] text-slate-600">
                    Locality: {t.locality.localityName}, {t.locality.city} ({t.locality.radiusKm} km)
                  </p>
                )}
              </div>

              <div className="flex gap-2">
                {t.user.status === 'ACTIVE' ? (
                  <button
                    type="button"
                    onClick={() => void handleUserStatus(t.user._id, 'SUSPENDED')}
                    className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                  >
                    Suspend
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleUserStatus(t.user._id, 'ACTIVE')}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Activate
                  </button>
                )}
              </div>
            </div>
          ))}
          {travellers.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-400">No commuters registered yet.</div>
          )}
        </div>
      )}
    </div>
  );
}
