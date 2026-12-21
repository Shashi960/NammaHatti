'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { TravellerTrip } from '@/types/traveller';
import { RoutePool } from '@/types/routePool';
import { Badge } from '@/components/ui/Badge';
import { PartnerPendingGate } from '@/components/partner/PartnerPendingGate';
import {
  Plus,
  Package,
  ShieldCheck,
  MapPin,
  Clock,
  ArrowRight,
  AlertTriangle,
  IndianRupee,
  Loader2,
} from 'lucide-react';

export default function PartnerHomePage() {
  const { user } = useAuth();
  const [trips, setTrips] = useState<TravellerTrip[]>([]);
  const [routePools, setRoutePools] = useState<RoutePool[]>([]);
  const [kyc, setKyc] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [checklist, setChecklist] = useState<any>(null);
  const [operationalAuthorized, setOperationalAuthorized] = useState(false);
  const [locality, setLocality] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    async function load() {
      try {
        setLoading(true);
        const res = await fetch('/api/partner/dashboard');
        const data = await res.json();
        if (res.ok) {
          setTrips(data.trips || []);
          setRoutePools(data.routePools || []);
          setKyc(data.kyc || null);
          setProfile(data.profile || null);
          setChecklist(data.checklist || null);
          setOperationalAuthorized(Boolean(data.operationalAuthorized));
          setLocality(data.locality || null);
        }
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [user]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#ea580c]" />
      </div>
    );
  }

  const isVerified = operationalAuthorized && kyc?.status === 'VERIFIED';
  if (!isVerified) {
    return (
      <PartnerPendingGate
        status={profile?.verificationStatus || kyc?.status || 'DRAFT'}
        decisionReason={profile?.decisionReason || kyc?.rejectionReason}
        additionalInfoRequest={profile?.additionalInfoRequest}
        checklist={checklist}
        profile={profile}
      />
    );
  }
  const totalEarnings = routePools
    .filter((p) => ['COMPLETED', 'IN_PROGRESS', 'ACCEPTED'].includes(p.status))
    .reduce((sum, p) => sum + (p.estimatedEarnings || 0), 0);
  const activePools = routePools.filter((p) => ['ACCEPTED', 'IN_PROGRESS'].includes(p.status));

  return (
    <div className="p-4 sm:p-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Partner Route Hub
            </h1>
            {isVerified ? (
              <Badge type="verified-traveller" />
            ) : (
              <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
                KYC: {kyc?.status || 'PENDING'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {locality
              ? `Verified Residential Locality: ${locality.localityName}, ${locality.city} (${locality.radiusKm} km cap)`
              : 'Complete KYC and residential locality binding to accept pooled routes'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/partner/verification"
            className="flex items-center space-x-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ShieldCheck className="h-4 w-4 text-[#0f766e]" />
            <span>Verification</span>
          </Link>
          <Link
            href="/partner/trips/new"
            className="flex items-center space-x-1.5 rounded-full bg-[#ea580c] px-4 py-2 text-xs font-bold text-white shadow hover:bg-orange-700"
          >
            <Plus className="h-4 w-4" />
            <span>Declare New Trip</span>
          </Link>
        </div>
      </div>

      {!isVerified && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-center justify-between gap-4">
          <div className="flex items-start space-x-3 text-xs text-amber-900">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">KYC verification is required before accepting customer orders.</p>
              <p className="text-amber-800 mt-0.5">
                You can declare travel trips, but route acceptance stays locked until identity and locality are approved.
              </p>
            </div>
          </div>
          <Link
            href="/partner/verification"
            className="rounded-full bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700 shrink-0"
          >
            Verify Now →
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-slate-500 flex items-center gap-1">
            <IndianRupee className="h-3.5 w-3.5" /> Route Earnings
          </span>
          <p className="text-2xl font-black text-slate-900">₹{totalEarnings}</p>
          <span className="text-[10px] text-emerald-600 font-semibold">From accepted/completed pools</span>
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-blue-900">Active Deliveries</span>
          <p className="text-2xl font-black text-blue-950">{activePools.length}</p>
          <span className="text-[10px] text-blue-700">Assigned route pools</span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-slate-500">Declared Trips</span>
          <p className="text-2xl font-black text-slate-900">{trips.length}</p>
          <span className="text-[10px] text-slate-500">Active commute journeys</span>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm space-y-1">
          <span className="text-xs font-medium text-emerald-900">Completed Pools</span>
          <p className="text-2xl font-black text-emerald-950">
            {routePools.filter((p) => p.status === 'COMPLETED').length}
          </p>
          <span className="text-[10px] text-emerald-700">Delivered via OTP</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900">My Declared Trips</h2>
            <Link href="/partner/trips" className="text-xs font-semibold text-[#ea580c] hover:underline">
              All Trips →
            </Link>
          </div>

          {trips.slice(0, 4).map((t) => (
            <div key={t._id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">
                  {t.origin.city} → {t.destination.city}
                </span>
                <span className="text-[11px] font-semibold text-slate-500">{t.travelDate}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {t.departureTime} - {t.estimatedArrivalTime}
                </span>
                <Link
                  href={`/partner/trips/${t._id}/matches`}
                  className="inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-3 py-1 text-[11px] font-bold text-white hover:bg-teal-800"
                >
                  <span>Find Compatible Orders</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ))}
          {trips.length === 0 && (
            <p className="text-center text-xs text-slate-400 py-6">No trips declared yet.</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900">Active Route Pools</h2>
            <Link href="/partner/deliveries" className="text-xs font-semibold text-[#ea580c] hover:underline">
              Active Deliveries →
            </Link>
          </div>

          {routePools.slice(0, 4).map((pool) => (
            <div key={pool._id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">
                  {pool.origin.city} → {pool.destination.city}
                </span>
                <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#0f766e]">
                  {pool.status}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="flex items-center gap-1">
                  <Package className="h-3.5 w-3.5" /> {pool.packageCount} pkg · ₹{pool.estimatedEarnings}
                </span>
                <Link
                  href={`/partner/route-pools/${pool._id}`}
                  className="text-xs font-bold text-[#0f766e] hover:underline flex items-center gap-1"
                >
                  <span>Open Checklist</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ))}
          {routePools.length === 0 && (
            <div className="text-center text-xs text-slate-400 py-6 flex flex-col items-center gap-1">
              <MapPin className="h-5 w-5 text-slate-300" />
              <span>No route pools yet. Match orders from a declared trip.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
