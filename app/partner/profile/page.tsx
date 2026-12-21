'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { User, Mail, Phone, MapPin, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export default function PartnerProfilePage() {
  const { user } = useAuth();
  const [kyc, setKyc] = useState<any>(null);
  const [locality, setLocality] = useState<any>(null);

  useEffect(() => {
    if (!user) return;
    fetch('/api/partner/dashboard')
      .then((r) => r.json())
      .then((d) => {
        if (d.kyc) setKyc(d.kyc);
        if (d.locality) setLocality(d.locality);
      })
      .catch(() => {});
  }, [user]);

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-extrabold text-slate-900">Partner Profile</h1>
        <p className="text-xs text-slate-500 mt-1">
          Identity verification metadata and verified residential locality centroid.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-full bg-orange-50 text-[#ea580c] flex items-center justify-center">
            <User className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{user?.name}</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-bold text-[#ea580c]">
              <ShieldCheck className="h-3 w-3" />
              <span>KYC Status: {kyc?.status || 'PENDING'}</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2 text-slate-700">
            <Mail className="h-4 w-4 text-slate-400" />
            <span>{user?.email}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700">
            <Phone className="h-4 w-4 text-slate-400" />
            <span>{user?.phone || 'Not provided'}</span>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-[#ea580c]" />
            <h3 className="font-bold text-sm text-slate-900">Verified Residential Locality</h3>
          </div>
          <Link
            href="/partner/verification"
            className="rounded-full bg-[#0f766e] px-4 py-1.5 text-xs font-bold text-white"
          >
            Manage Verification
          </Link>
        </div>

        {locality ? (
          <p className="text-xs text-slate-700">
            <strong>{locality.localityName}</strong>, {locality.city} ({locality.radiusKm} km radius · {locality.verificationStatus})
          </p>
        ) : (
          <p className="text-xs text-slate-500">No verified residential locality bound yet.</p>
        )}
      </div>
    </div>
  );
}
