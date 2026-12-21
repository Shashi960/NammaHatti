'use client';

import React, { useState } from 'react';
import { User, MapPin, Phone, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLocation } from '@/context/LocationContext';
import { LocationPicker } from '@/components/maps/LocationPicker';

export default function CustomerProfilePage() {
  const { user } = useAuth();
  const { currentLocation, setCurrentLocation, savedLocations } = useLocation();
  const [showPicker, setShowPicker] = useState(false);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">My Profile & Addresses</h1>
        <p className="text-xs text-slate-500 mt-1">
          Manage your WayBasket customer account details and saved delivery locations.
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
