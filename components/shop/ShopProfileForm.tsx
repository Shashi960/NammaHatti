'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { LocationPicker } from '@/components/maps/LocationPicker';
import { Location, createLocation } from '@/types/location';
import { Shop } from '@/types/shop';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

interface ShopProfileFormProps {
  mode: 'create' | 'edit';
  initialShop?: Shop | null;
  backHref?: string;
  onSaved?: (shop: Shop) => void;
}

export function ShopProfileForm({
  mode,
  initialShop = null,
  backHref = '/shop/dashboard',
  onSaved,
}: ShopProfileFormProps) {
  const router = useRouter();
  const { user, refreshUser } = useAuth();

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    const effectiveAddress =
      address.trim() || location.formattedAddress || 'Shop Street Address';

    try {
      if (mode === 'edit' && initialShop?._id) {
        const res = await fetch(`/api/shops/${initialShop._id}`, {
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
            location: {
              ...location,
              formattedAddress: location.formattedAddress || effectiveAddress,
              landmark,
            },
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Failed to update shop details');
          setLoading(false);
          return;
        }

        setSuccess('Shop details updated successfully.');
        setLoading(false);
        onSaved?.(data.shop);
        return;
      }

      const res = await fetch('/api/shops', {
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
          location: {
            ...location,
            formattedAddress: location.formattedAddress || effectiveAddress,
            landmark,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to setup shop');
        setLoading(false);
        return;
      }

      await refreshUser();
      router.push('/business/dashboard');
    } catch {
      setError(
        mode === 'edit'
          ? 'Network error updating shop details'
          : 'An error occurred during shop setup'
      );
      setLoading(false);
    }
  };

  const categoryOptions = [...categories];
  if (category && !categoryOptions.some((c) => c.name === category)) {
    categoryOptions.unshift({ slug: category.toLowerCase(), name: category });
  }

  return (
    <div className="space-y-5">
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
              Business / Store Name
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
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
              Contact Phone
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

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Business Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Tell customers about your products and specialties..."
            className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
          />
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

        {/* Location Picker */}
        <div className="space-y-2 pt-2">
          <label className="block text-xs font-semibold text-slate-900">
            Pinpoint Store Location on Map (Used for Route Matching)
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
                ? mode === 'edit'
                  ? 'Saving Changes...'
                  : 'Registering Shop...'
                : mode === 'edit'
                ? 'Save Shop Details'
                : 'Complete Registration & Open Dashboard'}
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
