import L from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import type { LiveUserPosition } from '@/hooks/useLiveUserLocation';
import type { NearbyDriver } from '@/types/api.types';
import type { MapCoordinates } from '@/types/map.types';
import {
  createStaticPinIcon,
  isMapReady,
  syncUserLocationLayer,
  type UserLocationLayerRefs,
} from '@/utils/leaflet-user-layer';

const DEFAULT_CENTER: MapCoordinates = { lat: 22.5726, lng: 88.3639 };

function createNearbyDriverIcon() {
  return L.divIcon({
    className: '',
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#14213D;border:2px solid #F4B400;color:#F4B400;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(20,33,61,0.38);">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="9"/>
        <circle cx="12" cy="12" r="2.2"/>
        <path d="M12 14.2V21"/>
        <path d="M3.5 9.5 9.8 11.5"/>
        <path d="M20.5 9.5 14.2 11.5"/>
      </svg>
    </div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export function DiscoveryMapCanvas({
  pickupCoordinates,
  destinationCoordinates,
  userLocation,
  nearbyDrivers = [],
  recenterSignal,
}: {
  pickupCoordinates: MapCoordinates | null;
  destinationCoordinates?: MapCoordinates | null;
  userLocation?: LiveUserPosition | null;
  nearbyDrivers?: NearbyDriver[];
  recenterSignal?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const dropMarkerRef = useRef<L.Marker | null>(null);
  const driversLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRefs = useRef<UserLocationLayerRefs>({ marker: null, accuracyCircle: null });
  const [tilesLoading, setTilesLoading] = useState(true);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const initialCenter = pickupCoordinates ?? userLocation ?? DEFAULT_CENTER;
    const map = L.map(el, {
      center: [initialCenter.lat, initialCenter.lng],
      zoom: 13,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: false,
    });
    mapRef.current = map;

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    });

    tileLayer.on('loading', () => {
      if (isMapReady(mapRef.current)) {
        setTilesLoading(true);
        setTileError(false);
      }
    });
    tileLayer.on('load', () => {
      if (isMapReady(mapRef.current)) {
        setTilesLoading(false);
      }
    });
    tileLayer.on('tileerror', () => {
      if (isMapReady(mapRef.current)) {
        setTilesLoading(false);
        setTileError(true);
      }
    });

    tileLayer.addTo(map);

    const resizeObserver = new ResizeObserver(() => {
      if (isMapReady(mapRef.current)) {
        mapRef.current.invalidateSize({ animate: false });
      }
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      pickupMarkerRef.current = null;
      dropMarkerRef.current = null;
      driversLayerRef.current = null;
      userLayerRefs.current = { marker: null, accuracyCircle: null };
      try {
        map.stop();
        map.off();
        map.remove();
      } catch {
        // Ignore teardown noise on fast unmounts
      }
      mapRef.current = null;
    };
    // Initial map creation only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!isMapReady(map)) return;

    if (pickupCoordinates) {
      if (!pickupMarkerRef.current) {
        pickupMarkerRef.current = L.marker([pickupCoordinates.lat, pickupCoordinates.lng], {
          icon: createStaticPinIcon('P', '#1E7F4F'),
          interactive: false,
        }).addTo(map);
      } else {
        pickupMarkerRef.current.setLatLng([pickupCoordinates.lat, pickupCoordinates.lng]);
      }
    } else if (pickupMarkerRef.current) {
      pickupMarkerRef.current.remove();
      pickupMarkerRef.current = null;
    }

    if (destinationCoordinates) {
      if (!dropMarkerRef.current) {
        dropMarkerRef.current = L.marker(
          [destinationCoordinates.lat, destinationCoordinates.lng],
          {
            icon: createStaticPinIcon('D', '#E11D48'),
            interactive: false,
          },
        ).addTo(map);
      } else {
        dropMarkerRef.current.setLatLng([destinationCoordinates.lat, destinationCoordinates.lng]);
      }
    } else if (dropMarkerRef.current) {
      dropMarkerRef.current.remove();
      dropMarkerRef.current = null;
    }

    if (pickupCoordinates && destinationCoordinates) {
      const bounds = L.latLngBounds([
        [pickupCoordinates.lat, pickupCoordinates.lng],
        [destinationCoordinates.lat, destinationCoordinates.lng],
      ]);
      map.fitBounds(bounds, { padding: [50, 90], maxZoom: 15, animate: true });
    } else if (pickupCoordinates) {
      map.setView([pickupCoordinates.lat, pickupCoordinates.lng], 14, { animate: true });
    }
  }, [pickupCoordinates, destinationCoordinates]);

  // Live Google-Maps blue dot tracking without re-centering unexpectedly on every jitter
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapReady(map)) return;
    syncUserLocationLayer(map, userLocation, userLayerRefs.current);
  }, [userLocation]);

  // Nearby verified online drivers around pickup
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapReady(map)) return;

    if (!driversLayerRef.current) {
      driversLayerRef.current = L.layerGroup().addTo(map);
    }
    const layer = driversLayerRef.current;
    layer.clearLayers();

    const driverIcon = createNearbyDriverIcon();
    for (const drv of nearbyDrivers) {
      if (!drv.approxLocation) continue;
      const marker = L.marker([drv.approxLocation.lat, drv.approxLocation.lng], {
        icon: driverIcon,
        zIndexOffset: 300,
      });
      const tooltipEl = document.createElement('span');
      const firstName = drv.name.split(' ')[0] || 'Driver';
      const ratingLabel =
        drv.ratingCount > 0 ? ` · ★${drv.ratingAvg.toFixed(1)}` : ' · Verified';
      tooltipEl.textContent = `${firstName}${ratingLabel} (${drv.distanceKm} km)`;
      marker.bindTooltip(tooltipEl, { direction: 'top', offset: [0, -14] });
      marker.addTo(layer);
    }
  }, [nearbyDrivers]);

  // Explicit recenter button press
  useEffect(() => {
    if (!recenterSignal) return;
    const map = mapRef.current;
    if (!isMapReady(map)) return;
    const target = userLocation ?? pickupCoordinates;
    if (target) {
      map.setView([target.lat, target.lng], Math.max(map.getZoom(), 15), { animate: true });
    }
    // Only fly on explicit recenterSignal increment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  return (
    <div className="relative h-full w-full bg-[#E5E7EB]">
      <div ref={containerRef} className="h-full w-full" />

      {tilesLoading && (
        <div className="pointer-events-none absolute left-3 top-20 z-[450] rounded-full bg-white/90 px-3 py-1 text-[11px] font-medium text-[#14213D] shadow-sm backdrop-blur">
          Loading map…
        </div>
      )}

      {tileError && (
        <div className="pointer-events-none absolute left-3 top-20 z-[450] rounded-full border border-red-200 bg-red-50/95 px-3 py-1 text-[11px] font-medium text-[#B3261E] shadow-sm">
          Map tiles temporarily unavailable
        </div>
      )}
    </div>
  );
}
