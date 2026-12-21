'use client';

import React, { useState } from 'react';
import { Navigation, AlertCircle, MapPin, Loader2 } from 'lucide-react';
import { useLocation } from '@/context/LocationContext';
import { LocationPicker } from './LocationPicker';

interface LocationPromptBannerProps {
  className?: string;
}

export function LocationPromptBanner({ className = '' }: LocationPromptBannerProps) {
  const {
    currentLocation,
    hasCustomLocation,
    setCurrentLocation,
    isLocating,
    locationError,
    detectCurrentLocation,
  } = useLocation();
  const [showPicker, setShowPicker] = useState(false);

  if (hasCustomLocation && !locationError) {
    return null;
  }

  return (
    <>
      <div
        className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          locationError
            ? 'border-amber-200 bg-amber-50 text-amber-900'
            : 'border-teal-200 bg-teal-50/70 text-slate-800'
        } ${className}`}
      >
        <div className="flex items-start gap-2.5 text-xs">
          {locationError ? (
            <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          ) : (
            <Navigation className="h-4 w-4 text-[#0f766e] shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-bold">
              {locationError
                ? 'Location Service Requires Attention'
                : 'Enable Location Service for Nearby Results'}
            </p>
            <p className="mt-0.5 text-[11px] opacity-90">
              {locationError ||
                'Allow browser & device GPS access so WayBasket centers results on your exact street.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void detectCurrentLocation()}
            disabled={isLocating}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0f766e] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-teal-800 transition-colors disabled:opacity-60"
          >
            {isLocating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{isLocating ? 'Requesting GPS...' : 'Allow & Detect GPS'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPicker(true)}
            className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <MapPin className="h-3.5 w-3.5 text-[#0f766e]" />
            <span>Search / Map</span>
          </button>
        </div>
      </div>

      {showPicker && (
        <LocationPicker
          initialLocation={currentLocation}
          title="Set Your Delivery Location"
          onConfirm={(loc) => {
            setCurrentLocation(loc);
            setShowPicker(false);
          }}
          onClose={() => setShowPicker(false)}
        />
      )}
    </>
  );
}
