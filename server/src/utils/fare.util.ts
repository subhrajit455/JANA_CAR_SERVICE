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
  minimumHours: number;
  hours?: number;
  markupType: MarkupType;
  markupValue: number; // paise if 'fixed', percent (0-100) if 'percentage'
  advancePercent: number; // 10 to 20
}

export interface TripPricingResult {
  billedHours: number;
  driverChargePaise: number;
  markupPaise: number;
  totalPaise: number;
  advancePercent: number;
  advancePaise: number;
  balancePaise: number;
  amountDuePaise: number; // advance - markup (+: admin pays driver, -: driver owes admin)
}

/**
 * Pure pricing & settlement calculation for single, round, and hourly trips.
 * Kept in one function so hourly/single/round formulas can evolve in one place.
 */
export function calculateTripPricing(input: TripPricingInput): TripPricingResult {
  let billedHours = 0;
  let driverChargePaise = 0;

  if (input.tripType === 'single') {
    billedHours = SINGLE_TRIP_WINDOW_HOURS;
    driverChargePaise = Math.round(input.singleTripChargePaise);
  } else if (input.tripType === 'round') {
    billedHours = ROUND_TRIP_WINDOW_HOURS;
    driverChargePaise = Math.round(input.roundTripChargePaise);
  } else {
    const requestedHours = input.hours ?? input.minimumHours;
    billedHours = Math.max(input.minimumHours, Math.ceil(requestedHours));
    driverChargePaise = Math.round(input.hourlyRatePaise * billedHours);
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
