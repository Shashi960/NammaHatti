'use client';

import React, { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import type { MapMarker, RoutePolyline } from './GoogleMap';

interface OsmLeafletMapProps {
  center: { lat: number; lng: number };
  zoom: number;
  markers: MapMarker[];
  polyline?: RoutePolyline;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  interactive?: boolean;
  className?: string;
  height?: string;
  onInitError?: () => void;
}

const COLOR_HEX: Record<NonNullable<MapMarker['color']>, string> = {
  brand: '#0f766e',
  teal: '#0f766e',
  route: '#0284c7',
  blue: '#0284c7',
  red: '#e11d48',
  green: '#16a34a',
  purple: '#7c3aed',
};

function createSafePopupElement(marker: MapMarker): HTMLElement {
  const root = document.createElement('div');
  root.style.minWidth = '150px';
  root.style.maxWidth = '240px';
  root.style.fontFamily = 'system-ui, -apple-system, sans-serif';

  const title = document.createElement('div');
  title.style.fontWeight = '700';
  title.style.fontSize = '13px';
  title.style.color = '#0f172a';
  title.textContent = marker.title;
  root.appendChild(title);

  if (marker.subtitle) {
    const sub = document.createElement('div');
    sub.style.fontSize = '11px';
    sub.style.color = '#475569';
    sub.style.marginTop = '2px';
    sub.textContent = marker.subtitle;
    root.appendChild(sub);
  }

  if (marker.details) {
    const details = document.createElement('div');
    details.style.fontSize = '11px';
    details.style.color = '#0f766e';
    details.style.fontWeight = '600';
    details.style.marginTop = '4px';
    details.textContent = marker.details;
    root.appendChild(details);
  }

  if (
    marker.actionHref &&
    marker.actionHref.startsWith('/') &&
    !marker.actionHref.startsWith('//')
  ) {
    const link = document.createElement('a');
    link.href = marker.actionHref;
    link.textContent = marker.actionLabel || 'View';
    link.style.display = 'inline-block';
    link.style.marginTop = '6px';
    link.style.padding = '3px 8px';
    link.style.borderRadius = '6px';
    link.style.backgroundColor = '#0f766e';
    link.style.color = '#ffffff';
    link.style.fontSize = '11px';
    link.style.fontWeight = '600';
    link.style.textDecoration = 'none';
    root.appendChild(link);
  }

  return root;
}

export function OsmLeafletMap({
  center,
  zoom,
  markers,
  polyline,
  onMapClick,
  interactive = true,
  className = '',
  height = '360px',
  onInitError,
}: OsmLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerGroupRef = useRef<any>(null);
  const leafletRef = useRef<any>(null);
  const onMapClickRef = useRef(onMapClick);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  // Initialize Leaflet map instance once on mount
  useEffect(() => {
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    async function init() {
      if (!containerRef.current || mapRef.current) return;
      try {
        const LModule = await import('leaflet');
        const L = LModule.default || LModule;
        if (cancelled || !containerRef.current) return;

        leafletRef.current = L;
        const map = L.map(containerRef.current, {
          center: [center.lat, center.lng],
          zoom,
          zoomControl: interactive,
          dragging: interactive,
          scrollWheelZoom: interactive,
          doubleClickZoom: interactive,
          touchZoom: interactive,
          boxZoom: interactive,
          keyboard: interactive,
          attributionControl: true,
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        }).addTo(map);

        const group = L.layerGroup().addTo(map);
        map.on('click', (e: any) => {
          if (onMapClickRef.current && e?.latlng) {
            onMapClickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
          }
        });

        mapRef.current = map;
        layerGroupRef.current = group;
        setMapReady(true);

        // Fix partial tile rendering when opened inside animated modals/drawers
        setTimeout(() => map.invalidateSize(), 150);
        if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
          resizeObserver = new ResizeObserver(() => {
            map.invalidateSize();
          });
          resizeObserver.observe(containerRef.current);
        }
      } catch (err) {
        console.warn('Leaflet initialization error:', err);
        onInitError?.();
      }
    }

    init();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      layerGroupRef.current = null;
    };
    // Intentionally initialize map once; updates handled by effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync center, zoom, markers, and route polyline
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    const L = leafletRef.current;
    if (!mapReady || !map || !group || !L) return;

    group.clearLayers();

    const boundsPoints: Array<[number, number]> = [];

    if (polyline && polyline.points.length > 1) {
      const latLngs = polyline.points.map((p) => [p.lat, p.lng] as [number, number]);
      latLngs.forEach((pt) => boundsPoints.push(pt));
      L.polyline(latLngs, {
        color: polyline.color || '#0f766e',
        weight: 4,
        opacity: 0.85,
      }).addTo(group);
    }

    markers.forEach((m, idx) => {
      const fillHex = COLOR_HEX[m.color || 'brand'] || '#0f766e';
      const cleanedLabel = (m.label || '')
        .replace(/[^\p{L}\p{N}\s]/gu, '')
        .trim();
      const labelText = cleanedLabel ? cleanedLabel.slice(0, 4) : String(idx + 1);

      const pinEl = document.createElement('div');
      pinEl.style.minWidth = '28px';
      pinEl.style.height = '28px';
      pinEl.style.padding = labelText.length > 2 ? '0 6px' : '0';
      pinEl.style.borderRadius = '9999px';
      pinEl.style.backgroundColor = fillHex;
      pinEl.style.border = '2.5px solid #ffffff';
      pinEl.style.boxShadow = '0 2px 6px rgba(15, 23, 42, 0.35)';
      pinEl.style.display = 'flex';
      pinEl.style.alignItems = 'center';
      pinEl.style.justifyContent = 'center';
      pinEl.style.color = '#ffffff';
      pinEl.style.fontSize = '11px';
      pinEl.style.fontWeight = '700';
      pinEl.style.lineHeight = '1';
      pinEl.textContent = labelText;

      const icon = L.divIcon({
        html: pinEl,
        className: 'waybasket-osm-pin',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });

      const leafletMarker = L.marker([m.latitude, m.longitude], { icon }).addTo(group);
      leafletMarker.bindPopup(createSafePopupElement(m));
      leafletMarker.on('click', () => {
        m.onClick?.();
      });

      boundsPoints.push([m.latitude, m.longitude]);
    });

    if (boundsPoints.length > 1) {
      map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 15 });
    } else {
      map.setView([center.lat, center.lng], zoom, { animate: true });
    }
  }, [mapReady, center.lat, center.lng, zoom, markers, polyline]);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-inner ${className}`}
      style={{ height }}
    >
      <div ref={containerRef} className="h-full w-full z-0" />

      {/* Provider indicator */}
      <div className="pointer-events-none absolute bottom-2 left-2 z-[400] flex items-center gap-1.5 rounded-md bg-white/90 px-2 py-1 text-[10px] font-semibold text-slate-700 shadow-sm border border-slate-200 backdrop-blur">
        <span className="h-2 w-2 rounded-full bg-[#0f766e]" />
        <span>OpenStreetMap</span>
        <span className="hidden sm:inline font-mono text-slate-400">
          {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
        </span>
      </div>
    </div>
  );
}
