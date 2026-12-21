'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { Badge } from '@/components/ui/Badge';
import { Location, createLocation } from '@/types/location';
import { PartnerVehicleType } from '@/types/traveller';
import {
  ShieldCheck,
  Lock,
  AlertTriangle,
  CheckCircle,
  Loader2,
  Car,
  Upload,
  Send,
  Save,
  Check,
  MapPin,
} from 'lucide-react';

const VEHICLE_OPTIONS: Array<{ value: PartnerVehicleType; label: string; motorized: boolean }> = [
  { value: 'WALKING', label: 'On Foot (Walking)', motorized: false },
  { value: 'BICYCLE', label: 'Bicycle', motorized: false },
  { value: 'TWO_WHEELER', label: 'Two-Wheeler (Scooter / Motorcycle)', motorized: true },
  { value: 'THREE_WHEELER', label: 'Three-Wheeler', motorized: true },
  { value: 'FOUR_WHEELER', label: 'Four-Wheeler (Car / Van)', motorized: true },
];

export default function PartnerVerificationPage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [locality, setLocality] = useState<any>(null);
  const [checklist, setChecklist] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Pilot Partner Application Form Fields (NO emergency contact, NO DOB, NO Aadhaar/PAN/DL#/RC#)
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [residentialAddress, setResidentialAddress] = useState('');
  const [vehicleType, setVehicleType] = useState<PartnerVehicleType>('BICYCLE');
  const [hasValidLicenceDecl, setHasValidLicenceDecl] = useState(false);
  const [hasVehicleDecl, setHasVehicleDecl] = useState(false);
  const [maxPackageCapacity, setMaxPackageCapacity] = useState(5);
  const [maxWeightKg, setMaxWeightKg] = useState(15);
  const [preferredAreasInput, setPreferredAreasInput] = useState('');
  const [supportingEvidenceUrls, setSupportingEvidenceUrls] = useState<string[]>([]);
  const [age18PlusDeclared, setAge18PlusDeclared] = useState(false);

  // Locality Centroid Fields (1-7 km cap)
  const [localityName, setLocalityName] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [changeReason, setChangeReason] = useState('');
  const [selectedLoc, setSelectedLoc] = useState<Location>(
    createLocation({
      formattedAddress: 'Pin or search your residential area centroid',
      latitude: 12.9716,
      longitude: 77.5946,
      city: '',
      postalCode: '',
    })
  );

  // Consent & Submit
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [responseNote, setResponseNote] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadApplication = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/partner/application');
      const data = await res.json();
      if (data.profile) {
        const p = data.profile;
        setProfile(p);
        setFullName(p.fullName || user?.name || '');
        setPhone(p.phone || user?.phone || '');
        setEmail(p.email || user?.email || '');
        setProfilePhotoUrl(p.profilePhotoUrl || '');
        setResidentialAddress(p.residentialAddress || '');
        setVehicleType(p.vehicleType || 'BICYCLE');
        setHasValidLicenceDecl(Boolean(p.hasValidDrivingLicenceDeclared));
        setHasVehicleDecl(Boolean(p.hasVehicleEligibilityDeclared));
        setMaxPackageCapacity(p.maxPackageCapacity ?? 5);
        setMaxWeightKg(p.maxWeightKg ?? 15);
        setPreferredAreasInput(
          Array.isArray(p.preferredTravelAreas) ? p.preferredTravelAreas.join(', ') : ''
        );
        setSupportingEvidenceUrls(
          Array.isArray(p.supportingEvidenceUrls) ? p.supportingEvidenceUrls : []
        );
        setAge18PlusDeclared(Boolean(p.age18PlusDeclared));
      }
      if (data.locality) {
        setLocality(data.locality);
        setLocalityName(data.locality.localityName || '');
        setCity(data.locality.city || '');
        setPostalCode(data.locality.postalCode || '');
        setRadiusKm(data.locality.radiusKm || 5);
        if (data.locality.centroid) {
          setSelectedLoc(
            createLocation({
              formattedAddress: `${data.locality.localityName}, ${data.locality.city}`,
              latitude: data.locality.centroid.latitude,
              longitude: data.locality.centroid.longitude,
              city: data.locality.city,
              postalCode: data.locality.postalCode,
            })
          );
        }
      }
      if (data.checklist) {
        setChecklist(data.checklist);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void loadApplication();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    purpose: 'partner_profile' | 'partner_evidence'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    if (purpose === 'partner_profile') setUploadingPhoto(true);
    else setUploadingEvidence(true);

    try {
      const fd = new FormData();
      fd.append('purpose', purpose);
      fd.append('visibility', purpose === 'partner_evidence' ? 'private' : 'public');
      fd.append('file', file);
      const res = await fetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Upload failed' });
      } else if (data.url) {
        if (purpose === 'partner_profile') {
          setProfilePhotoUrl(data.url);
        } else {
          setSupportingEvidenceUrls((prev) => [...prev, data.url].slice(0, 6));
        }
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error uploading image' });
    } finally {
      if (purpose === 'partner_profile') setUploadingPhoto(false);
      else setUploadingEvidence(false);
      e.target.value = '';
    }
  };

  const buildApplicationPayload = () => ({
    fullName: fullName.trim(),
    phone: phone.trim(),
    email: email.trim(),
    profilePhotoUrl,
    residentialAddress: residentialAddress.trim(),
    vehicleType,
    hasValidDrivingLicenceDeclared: hasValidLicenceDecl,
    hasVehicleEligibilityDeclared: hasVehicleDecl,
    maxPackageCapacity: Number(maxPackageCapacity) || 5,
    maxWeightKg: Number(maxWeightKg) || 15,
    preferredTravelAreas: preferredAreasInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    supportingEvidenceUrls,
    age18PlusDeclared,
    ...(locality?.verificationStatus !== 'ADMIN_APPROVED' && (localityName || city)
      ? {
          locality: {
            localityName: localityName.trim() || selectedLoc.city || 'Local Area',
            city: city.trim() || selectedLoc.city || 'Local Town',
            postalCode: postalCode.trim() || selectedLoc.postalCode || '000000',
            latitude: selectedLoc.latitude,
            longitude: selectedLoc.longitude,
            radiusKm: Math.min(Math.max(Number(radiusKm) || 5, 1), 7),
            reason: 'Initial partner residential locality application',
          },
        }
      : {}),
  });

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/partner/application', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildApplicationPayload()),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not save application draft' });
      } else {
        setProfile(data.profile);
        setLocality(data.locality);
        setChecklist(data.checklist);
        setFeedback({ type: 'ok', text: 'Application profile draft saved.' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForReview = async () => {
    if (!consentAccepted) {
      setFeedback({
        type: 'err',
        text: 'Please read and accept the Draft Delivery Partner Agreement before submitting.',
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      // Save latest profile inputs first, then submit for manual admin review
      const saveRes = await fetch('/api/partner/application', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildApplicationPayload()),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) {
        setFeedback({ type: 'err', text: saveData.error || 'Could not save fields before submit' });
        return;
      }

      const subRes = await fetch('/api/partner/application/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consentAccepted: true,
          responseNote: responseNote.trim(),
        }),
      });
      const subData = await subRes.json();
      if (!subRes.ok) {
        setFeedback({
          type: 'err',
          text: subData.error || 'Could not submit application for verification',
        });
      } else {
        setFeedback({
          type: 'ok',
          text: 'Application submitted! Status is now PENDING VERIFICATION for manual admin review.',
        });
        await loadApplication();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestLocalityChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/traveller/locality', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          localityName: localityName.trim(),
          city: city.trim(),
          postalCode: postalCode.trim() || '000000',
          latitude: selectedLoc.latitude,
          longitude: selectedLoc.longitude,
          radiusKm: Math.min(Math.max(Number(radiusKm) || 5, 1), 7),
          reason: changeReason.trim() || 'Requested residential locality change',
          supportingEvidenceUrls,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Locality change request failed' });
      } else {
        setFeedback({
          type: 'ok',
          text:
            data.message ||
            'Locality change queued for admin approval. Previously verified locality stays active.',
        });
        setChangeReason('');
        await loadApplication();
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#ea580c]" />
      </div>
    );
  }

  const status = profile?.verificationStatus || 'DRAFT';
  const isVerified = status === 'VERIFIED';
  const isMotorized = ['TWO_WHEELER', 'THREE_WHEELER', 'FOUR_WHEELER'].includes(vehicleType);
  const canSubmit = ['DRAFT', 'ADDITIONAL_INFORMATION_REQUIRED', 'REJECTED'].includes(status);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Delivery Partner Application & Verification
            </h1>
            {isVerified ? (
              <Badge type="verified-traveller" />
            ) : (
              <span
                data-testid="partner-status-pill"
                className="rounded-full bg-amber-50 px-3 py-0.5 text-xs font-bold text-amber-800 border border-amber-200"
              >
                {status.replace(/_/g, ' ')}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Manual pilot identity, contact, age 18+, residential locality (5–7 km delivery cap), and vehicle readiness.
          </p>
        </div>

        <Link
          href="/partner/home"
          className="inline-flex items-center space-x-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-sm shrink-0"
        >
          <Car className="h-4 w-4 text-[#ea580c]" />
          <span>{isVerified ? 'Partner Dashboard' : 'Status Summary'}</span>
        </Link>
      </div>

      {/* Status Notice */}
      {!isVerified ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">
              Delivery operations become available only after administrator approval.
            </p>
            <p className="leading-relaxed">
              During pilot onboarding, WayBasket administrators verify identity manually (in-person or live video check) and call/visit to verify mobile contact. Manual review is an operational trust check and not government-certified KYC.
            </p>
            {profile?.additionalInfoRequest && (
              <p className="rounded bg-white border border-amber-300 p-2 font-semibold mt-1">
                Requested Additional Information: {profile.additionalInfoRequest}
              </p>
            )}
            {profile?.decisionReason && !profile?.additionalInfoRequest && (
              <p className="rounded bg-white border border-slate-200 p-2 font-semibold mt-1">
                Admin Note: {profile.decisionReason}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3 text-xs text-emerald-950">
          <CheckCircle className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Verified Delivery Partner</p>
            <p>
              Approved for deliveries inside{' '}
              <strong>
                {locality?.localityName}, {locality?.city} ({locality?.radiusKm || 5} km cap)
              </strong>
              . Pickup shops may lie outside your residential area along your declared trip.
            </p>
          </div>
        </div>
      )}

      {/* Privacy Notice */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 flex items-start gap-2.5">
        <Lock className="h-4 w-4 text-[#0f766e] shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-slate-900">Pilot Data Minimization Rule</p>
          <p>
            Do NOT enter Aadhaar numbers, PAN numbers, driving licence numbers, vehicle registration numbers, dates of birth, or emergency contacts. Do NOT upload scanned government identity cards.
          </p>
        </div>
      </div>

      {/* Checklist Overview */}
      {checklist && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#0f766e]" />
            <span>Profile Completion Checklist</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {checklist.items.map((it: any) => (
              <div key={it.key} className="flex items-center gap-2 rounded-lg bg-slate-50 p-2 border border-slate-100">
                <span
                  className={`h-4 w-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                    it.complete ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {it.complete ? <Check className="h-3 w-3" /> : '!'}
                </span>
                <span>{it.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border p-3.5 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Application Form */}
      <form
        onSubmit={handleSaveDraft}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6 text-xs"
      >
        <h2 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-2">
          1. Applicant Identity, Photo & Vehicle Details
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="h-20 w-20 rounded-2xl border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
            {profilePhotoUrl ? (
              <img src={profilePhotoUrl} alt="Partner profile" className="h-full w-full object-cover" />
            ) : (
              <span className="text-[10px] text-slate-400 text-center px-2">No Photo</span>
            )}
          </div>
          <div className="space-y-1.5">
            <label className="block font-bold text-slate-800">Profile Photograph</label>
            <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploadingPhoto ? 'Uploading...' : 'Upload Profile Photo (PNG/JPEG/WebP)'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleUpload(e, 'partner_profile')}
                className="hidden"
              />
            </label>
            <p className="text-[11px] text-slate-500">Clear face portrait only — never an identity card scan.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2.5"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Mobile Number</label>
            <input
              type="text"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2.5"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2.5"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Residential Address (visible to Admin reviewers only, never customers or shops)
          </label>
          <input
            type="text"
            required
            value={residentialAddress}
            onChange={(e) => setResidentialAddress(e.target.value)}
            placeholder="House/street and area name for pilot residence check"
            className="w-full rounded-lg border border-slate-300 p-2.5"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Vehicle Type</label>
            <select
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value as PartnerVehicleType)}
              className="w-full rounded-lg border border-slate-300 p-2.5 bg-white"
            >
              {VEHICLE_OPTIONS.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Max Package Count (1–20)</label>
            <input
              type="number"
              min={1}
              max={20}
              value={maxPackageCapacity}
              onChange={(e) => setMaxPackageCapacity(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 p-2.5"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Max Weight Capacity (kg, 1–50)</label>
            <input
              type="number"
              min={1}
              max={50}
              value={maxWeightKg}
              onChange={(e) => setMaxWeightKg(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 p-2.5"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Preferred Travel Areas / Corridors (comma-separated)
          </label>
          <input
            type="text"
            value={preferredAreasInput}
            onChange={(e) => setPreferredAreasInput(e.target.value)}
            placeholder="e.g. Town Center - Market Junction, East Suburb"
            className="w-full rounded-lg border border-slate-300 p-2.5"
          />
        </div>

        {isMotorized && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-2">
            <p className="font-bold text-blue-950">Motorized Vehicle Declarations (No Numbers Stored)</p>
            <label className="flex items-start gap-2 text-blue-950 cursor-pointer">
              <input
                type="checkbox"
                checked={hasValidLicenceDecl}
                onChange={(e) => setHasValidLicenceDecl(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                I hold a valid driving licence for {vehicleType.replace(/_/g, ' ').toLowerCase()} and will present it for manual inspection if checked (do NOT type your DL number).
              </span>
            </label>
            <label className="flex items-start gap-2 text-blue-950 cursor-pointer">
              <input
                type="checkbox"
                checked={hasVehicleDecl}
                onChange={(e) => setHasVehicleDecl(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                I confirm my vehicle meets applicable legal and carrying requirements (do NOT type registration/RC numbers).
              </span>
            </label>
          </div>
        )}

        {/* Non-ID Private Supporting Evidence */}
        <div className="space-y-2 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-slate-900">Non-Identity Supporting Evidence (Optional, Private ACL)</p>
              <p className="text-[11px] text-slate-500">
                Upload non-ID address utility bill or vehicle carrying photo only. Aadhaar, PAN, passport, or DL images are strictly blocked.
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploadingEvidence ? 'Uploading...' : 'Attach Private Evidence'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleUpload(e, 'partner_evidence')}
                className="hidden"
              />
            </label>
          </div>
          {supportingEvidenceUrls.length > 0 && (
            <p className="text-[11px] text-emerald-700 font-semibold">
              {supportingEvidenceUrls.length} private file(s) attached (accessible only by you and administrators).
            </p>
          )}
        </div>

        <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-semibold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={age18PlusDeclared}
            onChange={(e) => setAge18PlusDeclared(e.target.checked)}
            className="mt-0.5 rounded border-slate-300"
          />
          <span>I declare that I am at least 18 years old (no date of birth collected).</span>
        </label>

        {/* Residential Locality Section when initial application is not yet approved */}
        {locality?.verificationStatus !== 'ADMIN_APPROVED' && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <h3 className="text-sm font-bold text-slate-900">
              2. Initial Residential Locality & Delivery Radius (Default 5 km · Max 7 km)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                placeholder="Locality / Area Name"
                value={localityName}
                onChange={(e) => setLocalityName(e.target.value)}
                className="rounded-lg border border-slate-300 p-2.5"
              />
              <input
                type="text"
                placeholder="City / Town"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-lg border border-slate-300 p-2.5"
              />
              <input
                type="text"
                placeholder="Postal Code"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                className="rounded-lg border border-slate-300 p-2.5"
              />
              <input
                type="number"
                min={1}
                max={7}
                value={radiusKm}
                onChange={(e) => setRadiusKm(Math.min(7, Math.max(1, Number(e.target.value))))}
                className="rounded-lg border border-slate-300 p-2.5 font-bold"
              />
            </div>
            <LocationPicker
              initialLocation={selectedLoc}
              onConfirm={(loc) => {
                setSelectedLoc(loc);
                if (!localityName && loc.city) setLocalityName(loc.city);
                if (!city && loc.city) setCity(loc.city);
                if (!postalCode && loc.postalCode) setPostalCode(loc.postalCode);
              }}
              title="Pin Residential Locality Centroid"
              confirmButtonText="Confirm Locality Pin"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <button
            type="submit"
            disabled={saving || status === 'SUSPENDED'}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-5 py-2.5 font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving Draft...' : 'Save Application Draft'}</span>
          </button>
        </div>

        {canSubmit && (
          <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-4 space-y-3">
            <p className="font-bold text-slate-900">Submit for Manual Verification & Approval</p>
            {status === 'ADDITIONAL_INFORMATION_REQUIRED' && (
              <input
                type="text"
                placeholder="Note explaining what information you updated..."
                value={responseNote}
                onChange={(e) => setResponseNote(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-2.5"
              />
            )}
            <label className="flex items-start gap-2 text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                I confirm all details are accurate and accept the{' '}
                <Link href="/partner-agreement" target="_blank" className="font-bold text-[#0f766e] underline">
                  Delivery Partner Agreement (Draft)
                </Link>
                .
              </span>
            </label>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitForReview()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#ea580c] px-6 py-2.5 font-bold text-white shadow hover:bg-orange-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>{submitting ? 'Submitting...' : 'Submit Application for Review'}</span>
            </button>
          </div>
        )}
      </form>

      {/* Staged Locality Change Section once locality is ADMIN_APPROVED */}
      {locality?.verificationStatus === 'ADMIN_APPROVED' && (
        <form
          onSubmit={handleRequestLocalityChange}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-[#ea580c]" />
                <span>Residential Locality & Change Requests</span>
              </h2>
              <p className="text-slate-500">
                Active Approved Locality: <strong>{locality.localityName}, {locality.city}</strong> ({locality.radiusKm} km delivery radius). Changes require admin approval.
              </p>
            </div>
          </div>

          {locality.pendingChange && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
              <p className="font-bold">
                Pending Change Status: {locality.pendingChange.status.replace(/_/g, ' ')}
              </p>
              <p>
                Proposed: <strong>{locality.pendingChange.localityName}</strong> ({locality.pendingChange.city}, {locality.pendingChange.radiusKm} km) — Reason: {locality.pendingChange.reason}
              </p>
              {locality.pendingChange.rejectionReason && (
                <p className="font-semibold text-rose-700 mt-1">
                  Decline Reason: {locality.pendingChange.rejectionReason}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              placeholder="New Locality Name"
              value={localityName}
              onChange={(e) => setLocalityName(e.target.value)}
              className="rounded-lg border border-slate-300 p-2.5"
            />
            <input
              type="text"
              required
              placeholder="New City / Town"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-lg border border-slate-300 p-2.5"
            />
            <input
              type="text"
              placeholder="Postal Code"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              className="rounded-lg border border-slate-300 p-2.5"
            />
            <input
              type="number"
              min={1}
              max={7}
              value={radiusKm}
              onChange={(e) => setRadiusKm(Math.min(7, Math.max(1, Number(e.target.value))))}
              className="rounded-lg border border-slate-300 p-2.5 font-bold"
            />
          </div>

          <input
            type="text"
            required
            placeholder="Reason for residential locality change (e.g. relocated residence)..."
            value={changeReason}
            onChange={(e) => setChangeReason(e.target.value)}
            className="w-full rounded-lg border border-slate-300 p-2.5"
          />

          <LocationPicker
            initialLocation={selectedLoc}
            onConfirm={(loc) => setSelectedLoc(loc)}
            title="Pin Proposed Locality Centroid"
            confirmButtonText="Confirm Proposed Pin"
          />

          <button
            type="submit"
            disabled={submitting}
            className="rounded-full bg-[#0f766e] px-5 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {submitting ? 'Submitting Request...' : 'Request Locality Change (Pending Admin Approval)'}
          </button>
        </form>
      )}
    </div>
  );
}
