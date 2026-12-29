import { api } from '@/services/api';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface PlaceSuggestion {
  id: string;
  label: string;
  subtitle: string;
  address: string;
  pinCode?: string;
  lat: number;
  lng: number;
  source: 'saved' | 'osm' | 'postal';
}

export interface RouteSummary {
  coordinates: [number, number][];
  distanceKm: number;
  durationMinutes: number | null;
  bearingDegrees: number;
  directionLabel: string;
  isRoadRoute: boolean;
}

export function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s,+-]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(from: GeoPoint, to: GeoPoint): number {
  const earthRadiusKm = 6371;
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((earthRadiusKm * c).toFixed(2));
}

export function calculateBearing(from: GeoPoint, to: GeoPoint): {
  degrees: number;
  cardinal: string;
} {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const dLng = toRadians(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const brng = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = directions[Math.round(brng / 45) % 8];
  return { degrees: Math.round(brng), cardinal };
}

interface PhotonFallbackResponse {
  features?: Array<{
    properties: {
      osm_id?: number;
      name?: string;
      district?: string;
      city?: string;
      county?: string;
      state?: string;
      countrycode?: string;
      postcode?: string;
    };
    geometry: { coordinates: [number, number] };
  }>;
}

async function fallbackDirectPhoton(
  query: string,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  try {
    const params = new URLSearchParams({ q: query, limit: '6' });
    const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as PhotonFallbackResponse;
    return (data.features ?? [])
      .filter((f) => !f.properties.countrycode || f.properties.countrycode.toUpperCase() === 'IN')
      .map((f, idx): PlaceSuggestion | null => {
        const [lng, lat] = f.geometry.coordinates ?? [];
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const p = f.properties;
        const pinCode = p.postcode?.trim();
        const label = p.name?.trim() || p.district || p.city || p.county || p.state || query;
        const rest = [p.district, p.city, p.county, p.state].filter(Boolean).slice(0, 3).join(', ');
        return {
          id: `photon-${p.osm_id ?? idx}`,
          label,
          subtitle: pinCode && rest ? `${rest} — ${pinCode}` : rest || 'India',
          address: pinCode ? `${label}, ${rest} (${pinCode})` : `${label}, ${rest}`,
          pinCode,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          source: 'osm',
        };
      })
      .filter((x): x is PlaceSuggestion => x !== null);
  } catch {
    return [];
  }
}

export async function searchDynamicPlaces(
  query: string,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  try {
    const res = await api.get<{ success: boolean; data: PlaceSuggestion[] }>('/locations/search', {
      params: { q: trimmed },
      signal,
    });
    return res.data.data;
  } catch (err) {
    if (signal?.aborted) return [];
    void err;
    return fallbackDirectPhoton(trimmed, signal);
  }
}

export async function resolveFirstPlaceMatch(query: string): Promise<PlaceSuggestion | null> {
  const results = await searchDynamicPlaces(query);
  return results[0] || null;
}

export async function reverseGeocodePoint(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<string> {
  try {
    const res = await api.get<{
      success: boolean;
      data: { address: string; pinCode?: string };
    }>('/locations/reverse', {
      params: { lat, lng },
      signal,
    });
    if (res.data.data.address) {
      return res.data.data.address;
    }
  } catch {
    // Fallback below
  }

  return `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
}

interface OsrmRouteResponse {
  code: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry?: {
      coordinates: [number, number][];
    };
  }>;
}

export async function fetchRouteSummary(
  from: GeoPoint,
  to: GeoPoint,
  signal?: AbortSignal,
): Promise<RouteSummary> {
  const straightKm = haversineDistanceKm(from, to);
  const { degrees, cardinal } = calculateBearing(from, to);
  const fallback: RouteSummary = {
    coordinates: [
      [from.lat, from.lng],
      [to.lat, to.lng],
    ],
    distanceKm: straightKm,
    durationMinutes: null,
    bearingDegrees: degrees,
    directionLabel: `${cardinal} (${degrees}°)`,
    isRoadRoute: false,
  };

  if (straightKm < 0.02) {
    return fallback;
  }

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal });
    if (!res.ok) return fallback;
    const data = (await res.json()) as OsrmRouteResponse;
    const firstRoute = data.routes?.[0];
    if (data.code !== 'Ok' || !firstRoute) return fallback;

    const coords: [number, number][] =
      firstRoute.geometry?.coordinates && firstRoute.geometry.coordinates.length >= 2
        ? firstRoute.geometry.coordinates.map(([lng, lat]) => [lat, lng])
        : fallback.coordinates;

    return {
      coordinates: coords,
      distanceKm: Number((firstRoute.distance / 1000).toFixed(1)),
      durationMinutes: Math.max(1, Math.round(firstRoute.duration / 60)),
      bearingDegrees: degrees,
      directionLabel: `${cardinal} (${degrees}°)`,
      isRoadRoute: true,
    };
  } catch {
    return fallback;
  }
}
