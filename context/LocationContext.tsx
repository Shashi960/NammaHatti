'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Location, createLocation } from '@/types/location';

export type GeolocationPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

interface LocationContextType {
  currentLocation: Location;
  hasCustomLocation: boolean;
  setCurrentLocation: (loc: Location) => void;
  clearLocation: () => void;
  isLocating: boolean;
  locationError: string | null;
  clearLocationError: () => void;
  permissionStatus: GeolocationPermissionState;
  detectCurrentLocation: () => Promise<Location | null>;
  savedLocations: Location[];
  saveLocation: (loc: Location) => void;
}

const DEFAULT_NEUTRAL_LOCATION = createLocation({
  locationId: 'loc_unset',
  formattedAddress: 'Select or enable your location for nearby results',
  latitude: 0,
  longitude: 0,
  city: '',
  district: '',
  state: '',
  country: '',
  postalCode: '',
  landmark: '',
});

const LocationContext = createContext<LocationContextType | undefined>(undefined);

function getBrowserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function formatGeolocationError(err: any): { message: string; denied: boolean } {
  const code = err?.code;
  if (code === 1) {
    return {
      denied: true,
      message:
        'Location permission was denied. Allow Location access in your browser address bar and ensure OS Location Services are enabled, then retry.',
    };
  }
  if (code === 2) {
    return {
      denied: false,
      message:
        'Device Location Service is turned off or unavailable right now. Turn on Location Services in Windows/device settings, or search/click the map.',
    };
  }
  if (code === 3) {
    return {
      denied: false,
      message:
        'GPS signal timed out. Move near a window, verify device Location Services are on, or search/click the map.',
    };
  }
  return {
    denied: false,
    message: 'Unable to fetch current GPS location. You can search or pin your area on the map.',
  };
}

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [currentLocation, setCurrentLocationState] = useState<Location>(DEFAULT_NEUTRAL_LOCATION);
  const [hasCustomLocation, setHasCustomLocation] = useState<boolean>(false);
  const [savedLocations, setSavedLocations] = useState<Location[]>([]);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<GeolocationPermissionState>('prompt');
  const savedLocationsRef = useRef<Location[]>([]);

  useEffect(() => {
    savedLocationsRef.current = savedLocations;
  }, [savedLocations]);

  const clearLocationError = useCallback(() => {
    setLocationError(null);
  }, []);

  const saveLocation = useCallback((loc: Location) => {
    const prev = savedLocationsRef.current;
    const updated = [loc, ...prev.filter((l) => l.locationId !== loc.locationId && l.formattedAddress !== loc.formattedAddress)].slice(0, 5);
    setSavedLocations(updated);
    try {
      localStorage.setItem('wb_saved_locations', JSON.stringify(updated));
    } catch {
      // ignore
    }
  }, []);

  const setCurrentLocation = useCallback(
    (loc: Location) => {
      setCurrentLocationState(loc);
      setHasCustomLocation(true);
      setLocationError(null);
      saveLocation(loc);
      try {
        localStorage.setItem('wb_active_location', JSON.stringify(loc));
      } catch {
        // ignore storage quota errors
      }
    },
    [saveLocation]
  );

  const clearLocation = useCallback(() => {
    setCurrentLocationState(DEFAULT_NEUTRAL_LOCATION);
    setHasCustomLocation(false);
    setLocationError(null);
    try {
      localStorage.removeItem('wb_active_location');
    } catch {
      // ignore
    }
  }, []);

  const detectCurrentLocation = useCallback(async (): Promise<Location | null> => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return null;
    }

    if (!('geolocation' in navigator) || !navigator.geolocation) {
      setPermissionStatus('unsupported');
      setLocationError(
        'This browser does not support GPS Location Services. Search or click on the map instead.'
      );
      return null;
    }

    if (!window.isSecureContext) {
      setLocationError(
        'Browser blocks GPS on non-HTTPS network addresses. Use localhost / HTTPS, or search / tap on the map to set your location.'
      );
      return null;
    }

    setIsLocating(true);
    setLocationError(null);

    try {
      let position: GeolocationPosition;
      try {
        // Primary request triggers native OS/browser GPS & Location Service prompt
        position = await getBrowserPosition({
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 60000,
        });
      } catch (primaryErr: any) {
        // Retry with network/Wi-Fi accuracy on desktop if high-accuracy GPS times out or fails
        if (primaryErr?.code === 2 || primaryErr?.code === 3) {
          position = await getBrowserPosition({
            enableHighAccuracy: false,
            timeout: 10000,
            maximumAge: 180000,
          });
        } else {
          throw primaryErr;
        }
      }

      setPermissionStatus('granted');
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;

      try {
        const res = await fetch('/api/locations/geocode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'reverse', lat, lng }),
        });
        const data = await res.json();
        if (data.success && data.location) {
          setCurrentLocation(data.location);
          saveLocation(data.location);
          setIsLocating(false);
          return data.location;
        }
      } catch {
        // fallback below if reverse geocode network fails
      }

      const fallbackLoc = createLocation({
        formattedAddress: `GPS Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        latitude: lat,
        longitude: lng,
        city: 'Current Area',
        district: '',
        state: '',
        postalCode: '',
      });
      setCurrentLocation(fallbackLoc);
      saveLocation(fallbackLoc);
      setIsLocating(false);
      return fallbackLoc;
    } catch (err: any) {
      const formatted = formatGeolocationError(err);
      if (formatted.denied) {
        setPermissionStatus('denied');
      }
      setLocationError(formatted.message);
      setIsLocating(false);
      return null;
    }
  }, [saveLocation, setCurrentLocation]);

  // Monitor permission state cleanly & auto-prompt once on initial visit when no custom location is saved
  useEffect(() => {
    let hasStoredLocation = false;
    try {
      const stored = localStorage.getItem('wb_active_location');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.city && parsed.city !== 'Metro Alpha' && parsed.locationId !== 'loc_unset') {
          setCurrentLocationState(parsed);
          setHasCustomLocation(true);
          hasStoredLocation = true;
        }
      }
      const saved = localStorage.getItem('wb_saved_locations');
      if (saved) {
        setSavedLocations(JSON.parse(saved));
      }
    } catch {
      // ignore malformed storage
    }

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          setPermissionStatus(status.state as GeolocationPermissionState);
          status.onchange = () => {
            setPermissionStatus(status.state as GeolocationPermissionState);
          };
        })
        .catch(() => {
          // ignore browsers where Permissions API doesn't support geolocation
        });
    } else if (typeof navigator !== 'undefined' && !navigator.geolocation) {
      setPermissionStatus('unsupported');
    }

    if (!hasStoredLocation && typeof window !== 'undefined' && window.isSecureContext && 'geolocation' in navigator) {
      try {
        if (!sessionStorage.getItem('wb_gps_auto_requested')) {
          sessionStorage.setItem('wb_gps_auto_requested', '1');
          void detectCurrentLocation();
        }
      } catch {
        void detectCurrentLocation();
      }
    }
  }, [detectCurrentLocation]);

  return (
    <LocationContext.Provider
      value={{
        currentLocation,
        hasCustomLocation,
        setCurrentLocation,
        clearLocation,
        isLocating,
        locationError,
        clearLocationError,
        permissionStatus,
        detectCurrentLocation,
        savedLocations,
        saveLocation,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation() {
  const context = useContext(LocationContext);
  if (!context) {
    throw new Error('useLocation must be used within a LocationProvider');
  }
  return context;
}
