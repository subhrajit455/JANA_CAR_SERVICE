import type { MapCoordinates, RideBookingDraft } from '@/types/map.types';

const DRAFT_KEY = 'jcs_mobile_ride_draft_v1';

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatLocalTime(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function getDefaultFutureSchedule(offsetMinutes = 60): { date: string; time: string } {
  const target = new Date(Date.now() + offsetMinutes * 60 * 1000);
  return {
    date: formatLocalDate(target),
    time: formatLocalTime(target),
  };
}

export function isFutureDateTime(dateStr: string, timeStr: string, minLeadMinutes = 1): boolean {
  if (!dateStr || !timeStr) return false;
  const parsed = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() >= Date.now() + minLeadMinutes * 60 * 1000;
}

export function createEmptyRideDraft(): RideBookingDraft {
  const schedule = getDefaultFutureSchedule(120);
  return {
    tripType: 'One-Way',
    pickupCity: '',
    pickupPincode: '',
    pickupArea: '',
    pickupDistrict: '',
    pickupAddress: '',
    pickupPlaceId: undefined,
    pickupCoordinates: null,
    destinationCity: '',
    destinationPincode: '',
    destinationArea: '',
    destinationDistrict: '',
    destinationAddress: '',
    destinationPlaceId: undefined,
    destinationCoordinates: null,
    routeDistanceKm: null,
    routeDurationMin: null,
    travelDate: schedule.date,
    travelTime: schedule.time,
    expectedHours: 4,
    category: undefined,
  };
}

export function loadRideDraft(routeState?: Partial<RideBookingDraft> | null): RideBookingDraft {
  const base = createEmptyRideDraft();
  let stored: Partial<RideBookingDraft> = {};
  try {
    const rawSession = sessionStorage.getItem(DRAFT_KEY);
    const rawLocal = localStorage.getItem(DRAFT_KEY);
    if (rawLocal) stored = { ...stored, ...(JSON.parse(rawLocal) as Partial<RideBookingDraft>) };
    if (rawSession) stored = { ...stored, ...(JSON.parse(rawSession) as Partial<RideBookingDraft>) };
  } catch {
    // Ignore storage read issues
  }

  const merged: RideBookingDraft = {
    ...base,
    ...stored,
    ...(routeState ?? {}),
  };

  if (!isFutureDateTime(merged.travelDate, merged.travelTime, 5)) {
    const fallback = getDefaultFutureSchedule(60);
    merged.travelDate = fallback.date;
    merged.travelTime = fallback.time;
  }

  return merged;
}

export function saveRideDraft(draft: RideBookingDraft): void {
  try {
    const serialized = JSON.stringify(draft);
    sessionStorage.setItem(DRAFT_KEY, serialized);
    localStorage.setItem(DRAFT_KEY, serialized);
  } catch {
    // Ignore storage write issues
  }
}

export function hasValidCoords(coords: MapCoordinates | null | undefined): coords is MapCoordinates {
  return Boolean(
    coords &&
      Number.isFinite(coords.lat) &&
      Number.isFinite(coords.lng) &&
      (Math.abs(coords.lat) > 0.0001 || Math.abs(coords.lng) > 0.0001),
  );
}

export function isSameRideLocation(
  pickupPlaceId: string | undefined,
  pickupCoords: MapCoordinates | null,
  destPlaceId: string | undefined,
  destCoords: MapCoordinates | null,
): boolean {
  if (pickupPlaceId && destPlaceId && pickupPlaceId === destPlaceId) {
    return true;
  }
  if (!hasValidCoords(pickupCoords) || !hasValidCoords(destCoords)) {
    return false;
  }
  return (
    Math.abs(pickupCoords.lat - destCoords.lat) <= 0.0005 &&
    Math.abs(pickupCoords.lng - destCoords.lng) <= 0.0005
  );
}
