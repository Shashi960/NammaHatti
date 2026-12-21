'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { User, MapPin, Phone, Mail, ShieldCheck, Store, Truck, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLocation } from '@/context/LocationContext';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { createLocation, Location } from '@/types/location';

export default function CustomerProfilePage() {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const { currentLocation, setCurrentLocation, savedLocations } = useLocation();
  const [showPicker, setShowPicker] = useState(false);

  const [applyMode, setApplyMode] = useState<'NONE' | 'SHOP_OWNER' | 'DELIVERY_PARTNER'>('NONE');
  const [submitting, setSubmitting] = useState(false);
  const [applyError, setApplyError] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  // Become Shop Owner fields
  const [shopName, setShopName] = useState('');
  const [shopCategory, setShopCategory] = useState('Grocery & Essentials');
  const [shopAddress, setShopAddress] = useState('');
  const [shopLoc, setShopLoc] = useState<Location>(
    createLocation({
      formattedAddress: currentLocation.formattedAddress || 'Shop Main Road',
      latitude: currentLocation.latitude || 12.9716,
      longitude: currentLocation.longitude || 77.5946,
      city: currentLocation.city || 'Local Town',
    })
  );

  // Become Delivery Partner fields
  const [localityName, setLocalityName] = useState('');
  const [partnerCity, setPartnerCity] = useState(currentLocation.city || '');
  const [radiusKm, setRadiusKm] = useState(5);
  const [age18PlusDeclared, setAge18PlusDeclared] = useState(false);

  const hasShopRole = Boolean(user?.roles?.includes('SHOP'));
  const hasPartnerRole = Boolean(user?.roles?.includes('TRAVELLER'));

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!consentAccepted) {
      setApplyError('Please review and accept the draft terms before submitting your application.');
      return;
    }
    if (applyMode === 'DELIVERY_PARTNER' && !age18PlusDeclared) {
      setApplyError('You must confirm that you are at least 18 years old.');
      return;
    }
    setApplyError('');
    setSubmitting(true);

    try {
      const payload =
        applyMode === 'SHOP_OWNER'
          ? {
              applicationType: 'SHOP_OWNER',
              consentAccepted: true,
              businessName: shopName,
              contactName: user.name,
              phone: user.phone || '+91 9000000000',
              email: user.email,
              category: shopCategory,
              address: shopAddress || shopLoc.formattedAddress,
              location: {
                ...shopLoc,
                formattedAddress: shopAddress || shopLoc.formattedAddress,
              },
            }
          : {
              applicationType: 'DELIVERY_PARTNER',
              consentAccepted: true,
              age18PlusDeclared: true,
              localityName: localityName || partnerCity,
              city: partnerCity || currentLocation.city || 'Local Town',
              latitude: currentLocation.latitude || 12.9716,
              longitude: currentLocation.longitude || 77.5946,
              radiusKm: Math.min(7, Math.max(1, Number(radiusKm) || 5)),
            };

      const res = await fetch('/api/auth/apply-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setApplyError(data.error || 'Application failed');
        setSubmitting(false);
        return;
      }

      await refreshUser();
      setApplyMode('NONE');
      router.push(data.redirectTo || (applyMode === 'SHOP_OWNER' ? '/business/dashboard' : '/partner/verification'));
    } catch {
      setApplyError('Network error submitting application');
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">My Profile & Addresses</h1>
        <p className="text-xs text-slate-500 mt-1">
          Manage your WayBasket customer account details, delivery locations, or apply for Merchant / Delivery Partner verification.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-full bg-teal-50 text-[#0f766e] flex items-center justify-center">
            <User className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{user?.name}</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-[#0f766e]">
              <ShieldCheck className="h-3 w-3" />
              <span>Active Role: {user?.activeRole}</span>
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

      {/* Role Applications */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div>
          <h3 className="font-bold text-sm text-slate-900">Sell or Deliver with WayBasket</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Applications always start in <strong>PENDING verification</strong> and require admin approval before public visibility or route acceptance.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
            <div>
              <p className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Store className="h-4 w-4 text-[#0f766e]" />
                <span>Become a Shop Owner</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Register your local shop. Your first store begins in pending verification until reviewed.
              </p>
            </div>
            {hasShopRole ? (
              <Link
                href="/business/dashboard"
                className="rounded-full bg-slate-100 px-4 py-2 text-center text-xs font-bold text-slate-800 hover:bg-slate-200"
              >
                Open Business Workspace →
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setApplyError('');
                  setApplyMode('SHOP_OWNER');
                }}
                className="rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                Apply as Shop Owner
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
            <div>
              <p className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Truck className="h-4 w-4 text-[#0f766e]" />
                <span>Become a Delivery Partner</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Submit your residential locality for KYC verification to collect & deliver pooled orders on your route.
              </p>
            </div>
            {hasPartnerRole ? (
              <Link
                href="/partner/verification"
                className="rounded-full bg-slate-100 px-4 py-2 text-center text-xs font-bold text-slate-800 hover:bg-slate-200"
              >
                View Partner Verification →
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setApplyError('');
                  setApplyMode('DELIVERY_PARTNER');
                }}
                className="rounded-full border border-[#0f766e] bg-teal-50 px-4 py-2 text-xs font-bold text-[#0f766e] hover:bg-teal-100"
              >
                Apply as Delivery Partner
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Delivery Location */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-[#0f766e]" />
            <h3 className="font-bold text-sm text-slate-900">Active Delivery Location</h3>
          </div>
          <button
            type="button"
            onClick={() => setShowPicker(true)}
            className="rounded-full bg-[#0f766e] px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
          >
            Update Location
          </button>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
          <p className="font-semibold text-slate-900">{currentLocation.city}</p>
          <p className="text-slate-600 mt-0.5">{currentLocation.formattedAddress}</p>
        </div>

        {savedLocations.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-600">Recent Locations</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {savedLocations.map((loc) => (
                <button
                  key={loc.locationId}
                  type="button"
                  onClick={() => setCurrentLocation(loc)}
                  className="text-left rounded-xl border border-slate-200 p-3 text-xs hover:border-[#0f766e] transition-colors"
                >
                  <p className="font-bold text-slate-900">{loc.city}</p>
                  <p className="text-[11px] text-slate-500 truncate">{loc.formattedAddress}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {applyMode !== 'NONE' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900">
                {applyMode === 'SHOP_OWNER'
                  ? 'Apply: Become a Shop Owner'
                  : 'Apply: Become a Delivery Partner'}
              </h3>
              <button
                type="button"
                onClick={() => setApplyMode('NONE')}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {applyError && (
              <div className="rounded-lg bg-rose-50 p-2.5 text-xs text-rose-700">{applyError}</div>
            )}
            <form onSubmit={handleApplySubmit} className="space-y-3 text-xs">
              {applyMode === 'SHOP_OWNER' ? (
                <>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Business Name</label>
                    <input
                      type="text"
                      required
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Category</label>
                    <input
                      type="text"
                      required
                      value={shopCategory}
                      onChange={(e) => setShopCategory(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Store Address</label>
                    <input
                      type="text"
                      required
                      value={shopAddress}
                      onChange={(e) => {
                        setShopAddress(e.target.value);
                        setShopLoc((prev) => ({ ...prev, formattedAddress: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-slate-300 p-2"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Residential Locality Name
                    </label>
                    <input
                      type="text"
                      required
                      value={localityName}
                      onChange={(e) => setLocalityName(e.target.value)}
                      placeholder="e.g. Ward 4 Center"
                      className="w-full rounded-lg border border-slate-300 p-2"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">City / Town</label>
                    <input
                      type="text"
                      required
                      value={partnerCity}
                      onChange={(e) => setPartnerCity(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Preferred Delivery Radius (1–7 km)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={7}
                      value={radiusKm}
                      onChange={(e) => setRadiusKm(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 p-2"
                    />
                  </div>
                  <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={age18PlusDeclared}
                      onChange={(e) => setAge18PlusDeclared(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <span>I confirm I am at least 18 years old.</span>
                  </label>
                </>
              )}
              <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  I accept the{' '}
                  <Link href="/terms" target="_blank" className="font-semibold text-[#0f766e] underline">Terms (Draft)</Link>,{' '}
                  <Link href="/privacy" target="_blank" className="font-semibold text-[#0f766e] underline">Privacy Policy (Draft)</Link>
                  {applyMode === 'SHOP_OWNER' && (
                    <>
                      {' '}and{' '}
                      <Link href="/shop-agreement" target="_blank" className="font-semibold text-[#0f766e] underline">Shop Owner Agreement (Draft)</Link>
                    </>
                  )}
                  {applyMode === 'DELIVERY_PARTNER' && (
                    <>
                      {' '}and{' '}
                      <Link href="/partner-agreement" target="_blank" className="font-semibold text-[#0f766e] underline">Delivery Partner Agreement (Draft)</Link>
                    </>
                  )}
                  .
                </span>
              </label>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-full bg-[#0f766e] py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {submitting ? 'Submitting Application...' : 'Submit Application (Pending Review)'}
              </button>
            </form>
          </div>
        </div>
      )}

      {showPicker && (
        <LocationPicker
          initialLocation={currentLocation}
          title="Update Delivery Location"
          onConfirm={(loc) => {
            setCurrentLocation(loc);
            setShowPicker(false);
          }}
          onClose={() => setShowPicker(false)}
        />
      )}
    </div>
  );
}
