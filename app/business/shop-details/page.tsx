'use client';

import React from 'react';
import Link from 'next/link';
import { useBusinessStore } from '@/context/BusinessStoreContext';
import { Badge } from '@/components/ui/Badge';
import { Store, MapPin, Clock, Phone, Mail, Pencil, PlusCircle, FileText } from 'lucide-react';

export default function BusinessShopDetailsPage() {
  const { selectedStore } = useBusinessStore();

  if (!selectedStore) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center space-y-4">
        <Store className="mx-auto h-12 w-12 text-[#0f766e]" />
        <h1 className="text-xl font-bold text-slate-900">Register Your First Store</h1>
        <p className="text-xs text-slate-500">
          Add your physical store address, operating hours, and map pin to start listing products.
        </p>
        <Link
          href="/business/stores/new"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0f766e] px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-teal-800"
        >
          <PlusCircle className="h-4 w-4" />
          <span>Add New Store</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-teal-50 text-[#0f766e] flex items-center justify-center">
            <Store className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold text-slate-900">
                {selectedStore.businessName}
              </h1>
              {selectedStore.verificationStatus === 'VERIFIED' ? (
                <Badge type="verified-shop" />
              ) : (
                <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                  {selectedStore.verificationStatus}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">{selectedStore.category}</p>
          </div>
        </div>

        <Link
          href={`/business/stores/edit?storeId=${selectedStore._id}`}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0f766e] px-4 py-2 text-xs font-bold text-white hover:bg-teal-800"
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>Edit Store Details</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Contact & Operations</h2>
          <p className="text-slate-600">Contact Person: <strong>{selectedStore.contactName}</strong></p>
          <p className="flex items-center gap-2 text-slate-700">
            <Phone className="h-4 w-4 text-slate-400" /> {selectedStore.phone}
          </p>
          <p className="flex items-center gap-2 text-slate-700">
            <Mail className="h-4 w-4 text-slate-400" /> {selectedStore.email}
          </p>
          <p className="flex items-center gap-2 text-slate-700">
            <Clock className="h-4 w-4 text-slate-400" /> Hours: {selectedStore.openingTime} – {selectedStore.closingTime}
          </p>
          <p className="text-slate-600">
            Minimum Order: <strong>{selectedStore.minOrderAmount ? `₹${selectedStore.minOrderAmount}` : 'No minimum'}</strong>
          </p>
          {selectedStore.businessRegistrationNumber && (
            <p className="flex items-center gap-2 text-slate-700">
              <FileText className="h-4 w-4 text-slate-400" /> Reg. Ref:{' '}
              {selectedStore.businessRegistrationNumber}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Pickup Location</h2>
          <p className="flex items-start gap-2 text-slate-700">
            <MapPin className="h-4 w-4 text-[#0f766e] shrink-0 mt-0.5" />
            <span>{selectedStore.address}</span>
          </p>
          {selectedStore.landmark && (
            <p className="text-slate-600">Landmark: {selectedStore.landmark}</p>
          )}
          <p className="text-slate-600">
            Locality: <strong>{selectedStore.location?.city}</strong>
            {selectedStore.location?.district ? `, ${selectedStore.location.district}` : ''}
          </p>
          <p className="text-[11px] text-slate-500">
            Coordinates: {selectedStore.location?.latitude?.toFixed(5)},{' '}
            {selectedStore.location?.longitude?.toFixed(5)}
          </p>
        </div>
      </div>

      {Array.isArray(selectedStore.images) && selectedStore.images.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Shopfront Photographs</h2>
          <div className="flex flex-wrap gap-3">
            {selectedStore.images.map((url, idx) => (
              <img
                key={`${url}-${idx}`}
                src={url}
                alt={`${selectedStore.businessName} photo ${idx + 1}`}
                className="h-24 w-32 rounded-xl border border-slate-200 object-cover"
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
