import axios from 'axios';
import { API_BASE_URL } from '@/services/api';
import type {
  DrivingRouteResult,
  MapAutocompleteResponse,
  MapCoordinates,
  ReverseGeocodeResult,
} from '@/types/map.types';

const MAPS_BASE_URL = API_BASE_URL.replace(/\/api\/v1\/?$/, '/api/maps');
const mapsHttp = axios.create({
  baseURL: MAPS_BASE_URL.endsWith('/maps') ? MAPS_BASE_URL : '/api/maps',
  withCredentials: true,
});

export async function autocompleteMapLocations(
  params: {
    text: string;
    role: 'pickup' | 'destination';
    page?: number;
    limit?: number;
    exact?: boolean;
  },
  signal?: AbortSignal,
): Promise<MapAutocompleteResponse> {
  const res = await mapsHttp.get<{ success: boolean; data: MapAutocompleteResponse }>(
    '/autocomplete',
    {
      params: {
        text: params.text,
        role: params.role,
        page: params.page ?? 1,
        limit: params.limit ?? 20,
        ...(params.exact ? { exact: '1' } : {}),
      },
      signal,
    },
  );
  return res.data.data;
}

export async function reverseGeocodeMapPoint(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<ReverseGeocodeResult> {
  const res = await mapsHttp.get<{ success: boolean; data: ReverseGeocodeResult }>(
    '/reverse-geocode',
    {
      params: { lat, lng },
      signal,
    },
  );
  return res.data.data;
}

export async function calculateMapDrivingRoute(
  pickup: MapCoordinates,
  destination: MapCoordinates,
  signal?: AbortSignal,
): Promise<DrivingRouteResult> {
  const res = await mapsHttp.post<{ success: boolean; data: DrivingRouteResult }>(
    '/route',
    { pickup, destination },
    { signal },
  );
  return res.data.data;
}
