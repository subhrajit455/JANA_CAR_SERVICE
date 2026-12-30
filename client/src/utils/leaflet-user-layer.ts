import L from 'leaflet';
import type { LiveUserPosition } from '@/hooks/useLiveUserLocation';

export function isMapReady(map: L.Map | null | undefined): map is L.Map {
  if (!map) return false;
  const internal = map as unknown as {
    _loaded?: boolean;
    _mapPane?: unknown;
    _container?: { _leaflet_id?: number };
  };
  return Boolean(internal._loaded && internal._mapPane && internal._container?._leaflet_id);
}

export function createStaticPinIcon(letter: 'P' | 'D', color: string) {
  return L.divIcon({
    className: '',
    html: `<div style="display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 3px 6px rgba(20,33,61,0.35));">
      <div style="width:28px;height:28px;border-radius:9999px;background:${color};border:2.5px solid #FFFFFF;color:#FFFFFF;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;font-family:IBM Plex Sans,sans-serif;">
        ${letter}
      </div>
      <div style="width:3px;height:8px;background:${color};border-radius:2px;margin-top:-1px;"></div>
    </div>`,
    iconSize: [28, 36],
    iconAnchor: [14, 35],
  });
}

function createGoogleBlueDotIcon(heading?: number | null) {
  const headingCone =
    heading !== null && heading !== undefined && Number.isFinite(heading)
      ? `<div style="position:absolute;top:-8px;left:50%;width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:10px solid rgba(37,99,235,0.45);transform:translateX(-50%) rotate(${heading}deg);transform-origin:6px 19px;"></div>`
      : '';

  return L.divIcon({
    className: '',
    html: `<div style="position:relative;width:22px;height:22px;display:flex;align-items:center;justify-content:center;">
      ${headingCone}
      <div class="jcs-blue-dot-ring" style="position:absolute;inset:0;border-radius:9999px;background:rgba(59,130,246,0.45);"></div>
      <div style="position:relative;width:14px;height:14px;border-radius:9999px;background:#2563EB;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(37,99,235,0.5);"></div>
    </div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

export interface UserLocationLayerRefs {
  marker: L.Marker | null;
  accuracyCircle: L.Circle | null;
}

export function syncUserLocationLayer(
  map: L.Map,
  userLocation: LiveUserPosition | null | undefined,
  refs: UserLocationLayerRefs,
): void {
  if (!isMapReady(map)) return;

  if (!userLocation) {
    if (refs.marker) {
      refs.marker.remove();
      refs.marker = null;
    }
    if (refs.accuracyCircle) {
      refs.accuracyCircle.remove();
      refs.accuracyCircle = null;
    }
    return;
  }

  const latLng: [number, number] = [userLocation.lat, userLocation.lng];
  const radiusMeters = Math.min(Math.max(userLocation.accuracy ?? 28, 15), 180);

  if (!refs.accuracyCircle) {
    refs.accuracyCircle = L.circle(latLng, {
      radius: radiusMeters,
      color: '#2563EB',
      fillColor: '#3B82F6',
      fillOpacity: 0.14,
      weight: 1,
      interactive: false,
    }).addTo(map);
  } else {
    refs.accuracyCircle.setLatLng(latLng);
    refs.accuracyCircle.setRadius(radiusMeters);
  }

  if (!refs.marker) {
    refs.marker = L.marker(latLng, {
      icon: createGoogleBlueDotIcon(userLocation.heading),
      interactive: false,
      zIndexOffset: 900,
    }).addTo(map);
  } else {
    refs.marker.setLatLng(latLng);
    refs.marker.setIcon(createGoogleBlueDotIcon(userLocation.heading));
  }
}
