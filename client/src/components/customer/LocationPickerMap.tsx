import L from 'leaflet';
import { Navigation } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { LiveUserPosition } from '@/hooks/useLiveUserLocation';
import type { MapCoordinates } from '@/types/map.types';
import {
  createStaticPinIcon,
  isMapReady,
  syncUserLocationLayer,
  type UserLocationLayerRefs,
} from '@/utils/leaflet-user-layer';

const FALLBACK_CENTER: MapCoordinates = { lat: 22.5726, lng: 88.3639 };

export function LocationPickerMap({
  centerPinMode,
  pickupCoordinates,
  destinationCoordinates,
  userLocation,
  routeGeometry,
  onCenterChanged,
}: {
  centerPinMode: 'route' | 'pickup' | 'destination';
  pickupCoordinates: MapCoordinates | null;
  destinationCoordinates: MapCoordinates | null;
  userLocation?: LiveUserPosition | null;
  routeGeometry: [number, number][] | null;
  onCenterChanged: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const dropMarkerRef = useRef<L.Marker | null>(null);
  const routePolylineRef = useRef<L.Polyline | null>(null);
  const userLayerRefs = useRef<UserLocationLayerRefs>({ marker: null, accuracyCircle: null });
  const isProgrammaticRef = useRef(false);
  const centerPinModeRef = useRef(centerPinMode);
  centerPinModeRef.current = centerPinMode;
  const onCenterChangedRef = useRef(onCenterChanged);
  onCenterChangedRef.current = onCenterChanged;

  const activeCoords =
    centerPinMode === 'pickup'
      ? pickupCoordinates ?? userLocation ?? destinationCoordinates ?? FALLBACK_CENTER
      : destinationCoordinates ?? pickupCoordinates ?? userLocation ?? FALLBACK_CENTER;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [activeCoords.lat, activeCoords.lng],
      zoom: 14,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: false,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    map.on('moveend', () => {
      if (!isMapReady(map)) return;
      if (isProgrammaticRef.current) {
        isProgrammaticRef.current = false;
        return;
      }
      if (centerPinModeRef.current === 'route') {
        return;
      }
      const center = map.getCenter();
      onCenterChangedRef.current(Number(center.lat.toFixed(6)), Number(center.lng.toFixed(6)));
    });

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
      routePolylineRef.current = null;
      userLayerRefs.current = { marker: null, accuracyCircle: null };
      try {
        map.stop();
        map.off();
        map.remove();
      } catch {
        // Ignore teardown issues
      }
      mapRef.current = null;
    };
    // Init once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fit route overview or pan to active Pickup/Drop pin when mode or coords change
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapReady(map)) return;

    if (centerPinMode === 'route') {
      if (pickupCoordinates && destinationCoordinates) {
        const points: [number, number][] =
          routeGeometry && routeGeometry.length >= 2
            ? routeGeometry
            : [
                [pickupCoordinates.lat, pickupCoordinates.lng],
                [destinationCoordinates.lat, destinationCoordinates.lng],
              ];
        isProgrammaticRef.current = true;
        map.fitBounds(L.latLngBounds(points), { padding: [46, 46], maxZoom: 15, animate: true });
      } else {
        isProgrammaticRef.current = true;
        map.setView([activeCoords.lat, activeCoords.lng], 13, { animate: true });
      }
      return;
    }

    const currentCenter = map.getCenter();
    const diffLat = Math.abs(currentCenter.lat - activeCoords.lat);
    const diffLng = Math.abs(currentCenter.lng - activeCoords.lng);
    if (diffLat > 0.0002 || diffLng > 0.0002) {
      isProgrammaticRef.current = true;
      map.setView([activeCoords.lat, activeCoords.lng], Math.max(map.getZoom(), 14), {
        animate: true,
      });
    }
  }, [
    centerPinMode,
    activeCoords.lat,
    activeCoords.lng,
    pickupCoordinates,
    destinationCoordinates,
    routeGeometry,
  ]);

  // Render P/D static markers + OSRM route line
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapReady(map)) return;

    const showStaticPickup = Boolean(pickupCoordinates && centerPinMode !== 'pickup');
    const showStaticDrop = Boolean(destinationCoordinates && centerPinMode !== 'destination');

    if (showStaticPickup && pickupCoordinates) {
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

    if (showStaticDrop && destinationCoordinates) {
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

    if (routePolylineRef.current) {
      routePolylineRef.current.remove();
      routePolylineRef.current = null;
    }

    if (routeGeometry && routeGeometry.length >= 2) {
      routePolylineRef.current = L.polyline(routeGeometry, {
        color: '#14213D',
        weight: 4,
        opacity: 0.9,
      }).addTo(map);
    }
  }, [centerPinMode, pickupCoordinates, destinationCoordinates, routeGeometry]);

  // Live Google-Maps blue dot tracking while picking or viewing route
  useEffect(() => {
    const map = mapRef.current;
    if (!isMapReady(map)) return;
    syncUserLocationLayer(map, userLocation, userLayerRefs.current);
  }, [userLocation]);

  const handleRecenterOnUser = () => {
    const map = mapRef.current;
    if (!isMapReady(map) || !userLocation) return;
    map.setView([userLocation.lat, userLocation.lng], 16, { animate: true });
  };

  const isRouteView = centerPinMode === 'route';
  const isPickup = centerPinMode === 'pickup';

  return (
    <div className="relative h-full w-full bg-[#E5E7EB]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Centered stationary pin overlay (hidden in View Route mode so map pans freely) */}
      {!isRouteView && (
        <div className="pointer-events-none absolute inset-0 z-[450] flex items-center justify-center">
          <div className="-mt-7 flex flex-col items-center">
            <div className="rounded-full bg-[#14213D] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow">
              {isPickup ? 'Pickup Pin' : 'Drop Pin'}
            </div>
            <div className="mt-1 flex flex-col items-center">
              {isPickup ? (
                <div className="h-5 w-5 rounded-full border-[3px] border-white bg-[#1E7F4F] shadow-md" />
              ) : (
                <div className="h-5 w-5 rounded-[4px] border-[3px] border-white bg-[#E11D48] shadow-md" />
              )}
              <div className="h-3 w-0.5 bg-[#14213D]" />
              <div className="h-1.5 w-1.5 rounded-full bg-[#14213D]/60" />
            </div>
          </div>
        </div>
      )}

      {/* Quick button to center onto live blue dot */}
      {userLocation && (
        <button
          type="button"
          onClick={handleRecenterOnUser}
          title="Jump to my live location"
          aria-label="Jump to my live location"
          className="absolute bottom-12 right-3 z-[450] flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-[#2563EB] shadow-md transition hover:bg-blue-50 active:scale-95"
        >
          <Navigation className="h-4 w-4 fill-[#2563EB] text-[#2563EB]" />
        </button>
      )}

      <div className="pointer-events-none absolute bottom-3 left-1/2 z-[450] -translate-x-1/2 whitespace-nowrap rounded-full bg-white/95 px-3 py-1 text-[11px] font-medium text-[#14213D] shadow-sm backdrop-blur">
        {isRouteView
          ? 'Route view · Pan or zoom without changing pins'
          : `Move map to adjust ${isPickup ? 'pickup' : 'drop'} location`}
      </div>
    </div>
  );
}
