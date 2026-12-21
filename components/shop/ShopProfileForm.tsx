'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useOptionalBusinessStore } from '@/context/BusinessStoreContext';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { Location, createLocation } from '@/types/location';
import { Shop } from '@/types/shop';
import { Loader2, CheckCircle2, AlertCircle, Clock, Upload, Trash2, Shield } from 'lucide-react';

interface ShopProfileFormProps {
  mode: 'create' | 'edit';
  initialShop?: Shop | null;
  backHref?: string;
  onSaved?: (shop: Shop) => void;
}

export function ShopProfileForm({
  mode,
  initialShop = null,
  backHref = '/business/dashboard',
  onSaved,
}: ShopProfileFormProps) {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const businessCtx = useOptionalBusinessStore();

  const isVerifiedStagedMode =
    mode === 'edit' &&
    user?.activeRole !== 'ADMIN' &&
    initialShop?.verificationStatus === 'VERIFIED';

  const [businessName, setBusinessName] = useState(initialShop?.businessName || '');
  const [contactName, setContactName] = useState(
    initialShop?.contactName || user?.name || ''
  );
  const [phone, setPhone] = useState(initialShop?.phone || user?.phone || '');
  const [email, setEmail] = useState(initialShop?.email || user?.email || '');
  const [category, setCategory] = useState(initialShop?.category || 'Grocery & Essentials');
  const [categories, setCategories] = useState<Array<{ slug: string; name: string }>>([]);
  const [description, setDescription] = useState(initialShop?.description || '');
  const [address, setAddress] = useState(initialShop?.address || '');
  const [landmark, setLandmark] = useState(initialShop?.landmark || '');
  const [openingTime, setOpeningTime] = useState(initialShop?.openingTime || '08:00');
  const [closingTime, setClosingTime] = useState(initialShop?.closingTime || '21:00');
  const [minOrderAmount, setMinOrderAmount] = useState<number>(
    initialShop?.minOrderAmount ?? 0
  );
  const [businessRegistrationNumber, setBusinessRegistrationNumber] = useState(
    initialShop?.businessRegistrationNumber || ''
  );
  const [images, setImages] = useState<string[]>(initialShop?.images || []);
  const [evidenceImages, setEvidenceImages] = useState<string[]>(
    initialShop?.verificationEvidenceImages || []
  );
  const [submissionNote, setSubmissionNote] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  const [location, setLocation] = useState<Location>(
    initialShop?.location ||
      createLocation({
        formattedAddress: 'Pin or search your shop address',
        latitude: 12.9716,
        longitude: 77.5946,
        city: 'Select City',
        district: '',
      })
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (mode === 'create' && user) {
      setContactName((prev) => prev || user.name || '');
      setPhone((prev) => prev || user.phone || '');
      setEmail((prev) => prev || user.email || '');
    }
  }, [mode, user]);

  useEffect(() => {
    if (initialShop) {
      setBusinessName(initialShop.businessName || '');
      setContactName(initialShop.contactName || '');
      setPhone(initialShop.phone || '');
      setEmail(initialShop.email || '');
      setCategory(initialShop.category || 'Grocery & Essentials');
      setDescription(initialShop.description || '');
      setAddress(initialShop.address || initialShop.location?.formattedAddress || '');
      setLandmark(initialShop.landmark || initialShop.location?.landmark || '');
      setOpeningTime(initialShop.openingTime || '08:00');
      setClosingTime(initialShop.closingTime || '21:00');
      setMinOrderAmount(initialShop.minOrderAmount ?? 0);
      setBusinessRegistrationNumber(initialShop.businessRegistrationNumber || '');
      setImages(Array.isArray(initialShop.images) ? initialShop.images : []);
      setEvidenceImages(
        Array.isArray(initialShop.verificationEvidenceImages)
          ? initialShop.verificationEvidenceImages
          : []
      );
      if (initialShop.location) {
        setLocation(initialShop.location);
      }
    }
  }, [initialShop]);

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((d) => {
        if (d.categories?.length) {
          setCategories(d.categories);
          if (mode === 'create' && !initialShop?.category) {
            setCategory(d.categories[0].name);
          }
        }
      })
      .catch(() => {});
  }, [mode, initialShop?.category]);

  const handlePhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    visibility: 'public' | 'private'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !initialShop?._id) return;
    setError('');
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append('purpose', 'store_asset');
      formData.append('storeId', initialShop._id);
      formData.append('visibility', visibility);
      formData.append('file', file);
      const res = await fetch('/api/uploads', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Image upload failed');
      } else if (data.url) {
        if (visibility === 'private') {
          setEvidenceImages((prev) => [...prev, data.url].slice(0, 6));
        } else {
          setImages((prev) => [...prev, data.url].slice(0, 8));
        }
      }
    } catch {
      setError('Network error uploading image');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    const effectiveAddress =
      address.trim() || location.formattedAddress || 'Shop Street Address';

    try {
      if (mode === 'edit' && initialShop?._id) {
        const endpoint =
          user?.activeRole === 'ADMIN'
            ? `/api/shops/${initialShop._id}`
            : `/api/business/stores/${initialShop._id}`;

        const res = await fetch(endpoint, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            businessName,
            contactName,
            phone,
            email,
            category,
            description,
            address: effectiveAddress,
            landmark,
            openingTime,
            closingTime,
            minOrderAmount: Number(minOrderAmount),
            businessRegistrationNumber,
            images,
            verificationEvidenceImages: evidenceImages,
            submissionNote,
            location: {
              ...location,
              formattedAddress: location.formattedAddress || effectiveAddress,
              landmark,
            },
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Failed to update store details');
          setLoading(false);
          return;
        }

        setSuccess(
          data.shop?.pendingChanges?.status === 'PENDING_REVIEW'
            ? 'Operational edits saved. Sensitive profile changes were queued for admin re-review while your verified store details remain live.'
            : 'Store details updated successfully.'
        );
        setLoading(false);
        await businessCtx?.refreshStores();
        onSaved?.(data.shop);
        return;
      }

      const res = await fetch('/api/business/stores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName,
          contactName,
          phone,
          email,
          category,
          description,
          address: effectiveAddress,
          landmark,
          openingTime,
          closingTime,
          minOrderAmount: Number(minOrderAmount),
          businessRegistrationNumber,
          images,
          location: {
            ...location,
            formattedAddress: location.formattedAddress || effectiveAddress,
            landmark,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create store draft');
        setLoading(false);
        return;
      }

      await refreshUser();
      await businessCtx?.refreshStores();
      if (data.shop?._id) {
        businessCtx?.setSelectedStoreId(data.shop._id);
      }
      onSaved?.(data.shop);
      router.push('/business/stores');
    } catch {
      setError('Network error saving store details');
      setLoading(false);
    }
  };

  const categoryOptions = [...categories];
  if (category && !categoryOptions.some((c) => c.name === category)) {
    categoryOptions.unshift({ slug: category.toLowerCase(), name: category });
  }

  return (
    <div className="space-y-5">
      {isVerifiedStagedMode && (
        <div
          data-testid="staged-review-notice"
          className="flex items-start gap-2.5 rounded-xl bg-blue-50 p-4 text-xs text-blue-950 border border-blue-200"
        >
          <Clock className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Approved Store — Sensitive Edits Require Re-Review</p>
            <p>
              Changes to verified fields (Business Name, Category, Contact Name, Phone, Email,
              Address, Registration Reference, or Map Location) are staged in{' '}
              <strong>Pending Changes</strong> for admin approval. Your currently verified profile
              stays active until approved.
            </p>
            {initialShop?.pendingChanges?.status === 'PENDING_REVIEW' && (
              <p className="font-bold text-amber-800 pt-1">
                Currently awaiting admin review:{' '}
                {Object.keys(initialShop.pendingChanges.proposedFields || {}).join(', ')}
              </p>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-4 text-xs font-medium text-rose-700 border border-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-emerald-50 p-4 text-xs font-medium text-emerald-800 border border-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{success}</span>
          </div>
          <Link
            href={backHref}
            className="inline-flex items-center justify-center rounded-full bg-emerald-700 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800"
          >
            Back to Dashboard
          </Link>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Business / Store Name {isVerifiedStagedMode && '(Re-review if changed)'}
            </label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. Apex Hardware & Electricals"
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Category {isVerifiedStagedMode && '(Re-review if changed)'}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            >
              {categoryOptions.length > 0 ? (
                categoryOptions.map((c) => (
                  <option key={c.slug} value={c.name}>
                    {c.name}
                  </option>
                ))
              ) : (
                <option value="Grocery & Essentials">Grocery & Essentials</option>
              )}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Contact Person Name
            </label>
            <input
              type="text"
              required
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Store Contact Phone
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Business Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Business Registration / Licence Ref (Optional where legally applicable)
            </label>
            <input
              type="text"
              maxLength={64}
              value={businessRegistrationNumber}
              onChange={(e) => setBusinessRegistrationNumber(e.target.value)}
              placeholder="Optional: Udyam / Shop Act / FSSAI Ref"
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Business Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Specialty goods, local products, pickup notes..."
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Opening Time
            </label>
            <input
              type="time"
              value={openingTime}
              onChange={(e) => setOpeningTime(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Closing Time
            </label>
            <input
              type="time"
              value={closingTime}
              onChange={(e) => setClosingTime(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Min. Order (₹)
            </label>
            <input
              type="number"
              min={0}
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(Number(e.target.value))}
              placeholder="0 for none"
              className="w-full rounded-lg border border-slate-300 p-2 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Store Street Address
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Shop No, Building, Street, Area"
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nearby Landmark (Optional)
            </label>
            <input
              type="text"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="e.g. Opposite Bus Stand"
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>
        </div>

        {/* Shopfront Photos + Optional Private Verification Evidence */}
        <div className="space-y-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Shopfront Photographs (Public store photos, max 2 MB)
              </p>
              <p className="text-[11px] text-slate-500">
                {mode === 'edit' && initialShop?._id
                  ? 'Validated PNG / JPEG / WebP uploads stored securely via configured storage driver.'
                  : 'Save store draft first to upload shopfront photographs.'}
              </p>
            </div>
            {mode === 'edit' && initialShop?._id && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#0f766e] bg-teal-50 px-3.5 py-1.5 text-xs font-bold text-[#0f766e] hover:bg-teal-100">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploadingImage ? 'Uploading...' : 'Upload Shopfront Photo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handlePhotoUpload(e, 'public')}
                  disabled={uploadingImage}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {images.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {images.map((url, idx) => (
                <div key={`${url}-${idx}`} className="relative h-20 w-24 rounded-lg border border-slate-200 overflow-hidden bg-slate-100">
                  <img src={url} alt={`Store photo ${idx + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove photo"
                    className="absolute top-1 right-1 rounded-full bg-slate-900/75 p-1 text-white hover:bg-rose-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {mode === 'edit' && initialShop?._id && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-[#0f766e]" />
                    <span>Optional Private Supporting Evidence (Admin & Owner Only)</span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Never upload Aadhaar numbers or personal ID cards. Optional shop utility bill or signage photo only.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100">
                  <Upload className="h-3 w-3" />
                  <span>Add Evidence</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handlePhotoUpload(e, 'private')}
                    disabled={uploadingImage}
                    className="hidden"
                  />
                </label>
              </div>
              {evidenceImages.length > 0 && (
                <p className="text-[11px] font-semibold text-[#0f766e]">
                  {evidenceImages.length} private evidence file(s) attached.
                </p>
              )}
            </div>
          )}
        </div>

        {isVerifiedStagedMode && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Note for Admin Reviewer (If requesting sensitive profile changes)
            </label>
            <input
              type="text"
              value={submissionNote}
              onChange={(e) => setSubmissionNote(e.target.value)}
              placeholder="Optional explanation for updated address, name, or contact details"
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>
        )}

        {/* Location Picker */}
        <div className="space-y-2 pt-2">
          <label className="block text-xs font-semibold text-slate-900">
            Store Location Coordinates (Map Picker or Manual Address Entry)
          </label>
          <LocationPicker
            initialLocation={location}
            onConfirm={(loc) => {
              setLocation(loc);
              if (loc.formattedAddress) {
                setAddress(loc.formattedAddress);
              }
              if (loc.landmark) {
                setLandmark(loc.landmark);
              }
            }}
            title="Set Shop Physical Coordinates"
            confirmButtonText="Apply Map Location"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="submit"
            disabled={loading}
            className="flex-1 rounded-full bg-[#0f766e] py-3 text-sm font-bold text-white shadow-md hover:bg-teal-800 transition-colors disabled:opacity-50 flex items-center justify-center space-x-2"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {loading
                ? 'Saving...'
                : mode === 'edit'
                ? isVerifiedStagedMode
                  ? 'Save / Submit Profile Changes'
                  : 'Save Draft Changes'
                : 'Save Store Draft'}
            </span>
          </button>

          {mode === 'edit' && (
            <Link
              href={backHref}
              className="rounded-full border border-slate-300 bg-white px-6 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </Link>
          )}
        </div>
      </form>
    </div>
  );
}
