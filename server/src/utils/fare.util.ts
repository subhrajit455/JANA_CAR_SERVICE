import {
  ROUND_TRIP_WINDOW_HOURS,
  SINGLE_TRIP_WINDOW_HOURS,
  type MarkupType,
  type TripType,
} from '../constants/enums.js';

export interface TripPricingInput {
  tripType: TripType;
  singleTripChargePaise: number;
  roundTripChargePaise: number;
  hourlyRatePaise: number;
  driverHourlyRatePaise?: number;
  minimumHours: number;
  hours?: number;
  distanceKm?: number;
  perKmRatePaise?: number;
  markupType: MarkupType;
  markupValue: number; // paise if 'fixed', percent (0-100) if 'percentage'
  advancePercent: number; // 10 to 20
}

export interface TripPricingResult {
  billedHours: number;
  billableKm: number;
  perKmRatePaise: number;
  hourlyRateUsedPaise: number;
  driverChargePaise: number;
  markupPaise: number;
  totalPaise: number;
  advancePercent: number;
  advancePaise: number;
  balancePaise: number;
  amountDuePaise: number; // advance - markup (+: admin pays driver, -: driver owes admin)
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((earthRadiusKm * c).toFixed(2));
}

export function estimateRoadDistanceKm(
  pickup: { lat: number; lng: number },
  destination: { lat: number; lng: number },
): number {
  const straight = haversineDistanceKm(pickup.lat, pickup.lng, destination.lat, destination.lng);
  if (straight <= 0.05) return 0;
  return Number((straight * 1.25).toFixed(1));
}

/**
 * Pure pricing & settlement calculation for single, round, and hourly trips.
 * Kept in one function so hourly/single/round formulas can evolve in one place.
 */
export function calculateTripPricing(input: TripPricingInput): TripPricingResult {
  let billedHours = 0;
  let billableKm = 0;
  const perKmRatePaise = Math.max(0, Math.round(input.perKmRatePaise ?? 0));
  const hourlyRateUsedPaise =
    input.driverHourlyRatePaise && input.driverHourlyRatePaise > 0
      ? Math.max(Math.round(input.hourlyRatePaise), Math.round(input.driverHourlyRatePaise))
      : Math.round(input.hourlyRatePaise);
  let driverChargePaise = 0;

  if (input.tripType === 'single') {
    billedHours = SINGLE_TRIP_WINDOW_HOURS;
    billableKm = input.distanceKm && input.distanceKm > 0 ? Math.ceil(input.distanceKm) : 0;
    driverChargePaise = Math.round(
      input.singleTripChargePaise + billableKm * perKmRatePaise,
    );
  } else if (input.tripType === 'round') {
    billedHours = ROUND_TRIP_WINDOW_HOURS;
    billableKm = input.distanceKm && input.distanceKm > 0 ? Math.ceil(input.distanceKm) * 2 : 0;
    driverChargePaise = Math.round(
      input.roundTripChargePaise + billableKm * perKmRatePaise,
    );
  } else {
    const requestedHours = input.hours ?? input.minimumHours;
    billedHours = Math.max(input.minimumHours, Math.ceil(requestedHours));
    driverChargePaise = Math.round(hourlyRateUsedPaise * billedHours);
  }

  const markupPaise =
    input.markupType === 'fixed'
      ? Math.round(input.markupValue)
      : Math.round((driverChargePaise * input.markupValue) / 100);

  const totalPaise = driverChargePaise + markupPaise;
  const advancePaise = Math.round((totalPaise * input.advancePercent) / 100);
  const balancePaise = totalPaise - advancePaise;
  const amountDuePaise = advancePaise - markupPaise;

  return {
    billedHours,
    billableKm,
    perKmRatePaise: input.tripType === 'hourly' ? 0 : perKmRatePaise,
    hourlyRateUsedPaise,
    driverChargePaise,
    markupPaise,
    totalPaise,
    advancePercent: input.advancePercent,
    advancePaise,
    balancePaise,
    amountDuePaise,
  };
}

export interface TripEndChargeInput {
  tripType: TripType;
  bookedHours: number;
  actualHours: number;
  extraHourRatePaise: number;
  totalPaise: number;
  advancePaise: number;
}

export interface TripEndChargeResult {
  extraHours: number;
  extraChargePaise: number;
  balancePaise: number;
}

/**
 * Computes overtime hours beyond the booking window and updated balance due to driver.
 */
export function calculateTripEndCharges(input: TripEndChargeInput): TripEndChargeResult {
  const actualRoundedHours = Math.ceil(input.actualHours);
  const extraHours =
    input.tripType === 'hourly' ? Math.max(0, actualRoundedHours - input.bookedHours) : 0;
  const extraChargePaise = Math.round(extraHours * input.extraHourRatePaise);
  const balancePaise = input.totalPaise + extraChargePaise - input.advancePaise;

  return {
    extraHours,
    extraChargePaise,
    balancePaise,
  };
}
