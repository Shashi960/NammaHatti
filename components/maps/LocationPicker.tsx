'use client';

import React, { useState } from 'react';
import { MapPin, Navigation, Check, Loader2, X, AlertCircle } from 'lucide-react';
import { Location, createLocation } from '@/types/location';
import { GoogleMap, MapMarker } from './GoogleMap';
import { PlaceAutocomplete } from './PlaceAutocomplete';
import { useLocation } from '@/context/LocationContext';

interface LocationPickerProps {
  initialLocation?: Location;
  onConfirm: (location: Location) => void;
  title?: string;
  confirmButtonText?: string;
  onClose?: () => void;
}

export function LocationPicker({
  initialLocation,
  onConfirm,
  title = 'Select Location',
  confirmButtonText = 'Confirm This Location',
  onClose,
}: LocationPickerProps) {
  const {
    detectCurrentLocation,
    isLocating,
    locationError,
    clearLocationError,
    savedLocations,
  } = useLocation();

  const hasValidInitialCoords =
    initialLocation &&
    initialLocation.locationId !== 'loc_unset' &&
    (initialLocation.latitude !== 0 || initialLocation.longitude !== 0);

  const [selectedLoc, setSelectedLoc] = useState<Location>(
    hasValidInitialCoords
      ? initialLocation!
      : createLocation({
          formattedAddress: 'Search, pin on map, or enter address manually',
          latitude: 12.9716,
          longitude: 77.5946,
          city: 'Local Area',
          district: '',
          state: '',
          country: '',
          postalCode: '',
        })
  );

  const [isReverseGeocoding, setIsReverseGeocoding] = useState(false);
  const [landmark, setLandmark] = useState(hasValidInitialCoords ? selectedLoc.landmark || '' : '');
  const [manualMode, setManualMode] = useState(false);
  const [manualStreet, setManualStreet] = useState('');
  const [manualCity, setManualCity] = useState('');
  const [manualPostal, setManualPostal] = useState('');
  const [resolvingManual, setResolvingManual] = useState(false);

  const handleApplyManualAddress = async () => {
    if (!manualStreet.trim() || !manualCity.trim()) return;
    clearLocationError();
    setResolvingManual(true);
    const fullText = `${manualStreet.trim()}, ${manualCity.trim()}${
      manualPostal.trim() ? `, ${manualPostal.trim()}` : ''
    }`;
    try {
      const res = await fetch('/api/locations/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: fullText }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.locations) && data.locations[0]) {
        const hit = data.locations[0];
        setSelectedLoc(
          createLocation({
            ...hit,
            formattedAddress: fullText,
            city: manualCity.trim(),
            postalCode: manualPostal.trim() || hit.postalCode || '',
            landmark,
          })
        );
        setManualMode(false);
        return;
      }
    } catch {
      // fallback to manual coordinates retained on map pin
    } finally {
      setResolvingManual(false);
    }

    setSelectedLoc((prev) =>
      createLocation({
        formattedAddress: fullText,
        latitude: prev.latitude,
        longitude: prev.longitude,
        city: manualCity.trim(),
        postalCode: manualPostal.trim(),
        landmark,
      })
    );
    setManualMode(false);
  };

  // When user clicks anywhere on map
  const handleMapClick = async (coords: { lat: number; lng: number }) => {
    clearLocationError();
    setIsReverseGeocoding(true);
    try {
      const res = await fetch('/api/locations/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'reverse', lat: coords.lat, lng: coords.lng }),
      });
      const data = await res.json();
      if (data.success && data.location) {
        setSelectedLoc({
          ...data.location,
          landmark,
        });
      } else {
        setSelectedLoc(
          createLocation({
            formattedAddress: `Selected Spot (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
            latitude: coords.lat,
            longitude: coords.lng,
            city: selectedLoc.city && selectedLoc.city !== 'Set Location' ? selectedLoc.city : 'Local Area',
            landmark,
          })
        );
      }
    } catch {
      setSelectedLoc(
        createLocation({
          formattedAddress: `Selected Spot (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
          latitude: coords.lat,
          longitude: coords.lng,
          city: selectedLoc.city && selectedLoc.city !== 'Set Location' ? selectedLoc.city : 'Local Area',
          landmark,
        })
      );
    } finally {
      setIsReverseGeocoding(false);
    }
  };

  const handleUseCurrentLocation = async () => {
    clearLocationError();
    const loc = await detectCurrentLocation();
    if (loc) {
      setSelectedLoc(loc);
      setLandmark(loc.landmark || '');
    }
  };

  const markers: MapMarker[] = [
    {
      id: 'selected_pin',
      latitude: selectedLoc.latitude,
      longitude: selectedLoc.longitude,
      title: 'Delivery / Stop Location',
      label: '📍 HERE',
      color: 'blue',
    },
  ];

  const content = (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm w-full">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center space-x-2">
          <MapPin className="h-5 w-5 text-[#0f766e]" />
          <h3 className="font-bold text-slate-900">{title}</h3>
        </div>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            className="inline-flex items-center space-x-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-[#0f766e] hover:bg-teal-100 transition-colors disabled:opacity-50"
          >
            {isLocating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Navigation className="h-3.5 w-3.5" />
            )}
            <span>{isLocating ? 'Locating...' : 'Use Current GPS'}</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Autocomplete Search */}
      {locationError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Location Service Issue</p>
            <p className="text-[11px] text-amber-800 mt-0.5">{locationError}</p>
          </div>
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            className="shrink-0 rounded-full bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
          >
            Retry GPS
          </button>
        </div>
      )}

      {savedLocations.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-600">Saved Locations:</p>
          <div className="flex flex-wrap gap-1.5">
            {savedLocations.map((loc) => (
              <button
                key={`${loc.locationId}-${loc.formattedAddress}`}
                type="button"
                onClick={() => {
                  clearLocationError();
                  setSelectedLoc(loc);
                  setLandmark(loc.landmark || '');
                }}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0f766e] hover:text-[#0f766e] max-w-full truncate"
              >
                <MapPin className="h-3 w-3 text-[#0f766e] shrink-0" />
                <span className="truncate">{loc.city || loc.formattedAddress}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="block text-xs font-medium text-slate-700">Search Area or Address</label>
          <button
            type="button"
            onClick={() => setManualMode((v) => !v)}
            className="text-[11px] font-semibold text-[#0f766e] hover:underline"
          >
            {manualMode ? 'Hide Manual Entry' : 'Enter Address Manually'}
          </button>
        </div>
        <PlaceAutocomplete
          onLocationSelect={(loc) => {
            clearLocationError();
            setSelectedLoc(loc);
          }}
          placeholder="Search by street, area, market or place..."
        />
      </div>

      {manualMode && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3 space-y-2 text-xs">
          <p className="font-bold text-slate-800">Manual Address Entry</p>
          <input
            type="text"
            value={manualStreet}
            onChange={(e) => setManualStreet(e.target.value)}
            placeholder="Street / Colony / Locality"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={manualCity}
              onChange={(e) => setManualCity(e.target.value)}
              placeholder="City / Town / Village"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
            <input
              type="text"
              value={manualPostal}
              onChange={(e) => setManualPostal(e.target.value)}
              placeholder="Postal Code"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </div>
          <button
            type="button"
            disabled={resolvingManual || !manualStreet.trim() || !manualCity.trim()}
            onClick={() => void handleApplyManualAddress()}
            className="rounded-full bg-[#0f766e] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {resolvingManual ? 'Applying Address...' : 'Apply Manual Address'}
          </button>
        </div>
      )}

      {/* Interactive Map */}
      <div>
        <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
          <span>Click anywhere on the map to reposition pin</span>
          {isReverseGeocoding && <span className="text-[#0f766e] font-medium">Resolving address...</span>}
        </div>
        <GoogleMap
          center={{ lat: selectedLoc.latitude, lng: selectedLoc.longitude }}
          markers={markers}
          onMapClick={handleMapClick}
          height="220px"
        />
      </div>

      {/* Address Confirmation Card */}
      <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700 border border-slate-200">
        <p className="font-semibold text-slate-900 mb-0.5">Selected Coordinates & Address:</p>
        <p className="text-slate-600 mb-2">{selectedLoc.formattedAddress}</p>
        <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-500">
          <div>Locality / City: <span className="font-medium text-slate-800">{selectedLoc.city}</span></div>
          <div>Postal Code: <span className="font-medium text-slate-800">{selectedLoc.postalCode || 'N/A'}</span></div>
        </div>

        {/* Optional Landmark */}
        <div className="mt-2.5">
          <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
            Landmark / House / Flat No. (Optional)
          </label>
          <input
            type="text"
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            placeholder="e.g. Near Water Tank, Flat 3B"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-[#0f766e] focus:outline-none"
          />
        </div>
      </div>

      <button
        type="button"
        onClick={() => onConfirm({ ...selectedLoc, landmark })}
        className="w-full flex items-center justify-center space-x-2 rounded-full bg-[#0f766e] hover:bg-teal-800 px-4 py-3 text-sm font-bold tracking-wider text-white shadow-md transition-colors"
      >
        <Check className="h-4 w-4" />
        <span>{confirmButtonText}</span>
      </button>
    </div>
  );

  if (onClose) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 overflow-y-auto animate-in fade-in"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="relative w-full max-w-lg bg-white rounded-xl shadow-2xl my-auto max-h-[92vh] overflow-y-auto">
          {content}
        </div>
      </div>
    );
  }

  return content;
}
