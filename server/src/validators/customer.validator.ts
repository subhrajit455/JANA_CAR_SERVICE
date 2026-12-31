import { z } from 'zod';
import { FUEL_TYPES, TRANSMISSION_TYPES, TRIP_TYPES } from '../constants/enums.js';

export const updateCustomerProfileSchema = z.object({
  name: z.string().trim().min(2).optional(),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/).optional(),
  defaultAddress: z.string().trim().optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export const carSchema = z.object({
  make: z.string().trim().min(1, 'Make is required'),
  modelName: z.string().trim().min(1, 'Model is required'),
  registrationNumber: z
    .string()
    .trim()
    .toUpperCase()
    .min(4, 'Valid registration number is required'),
  fuel: z.enum(FUEL_TYPES),
  transmission: z.enum(TRANSMISSION_TYPES),
  existingPhotoPaths: z.string().optional(),
});

export const savedPlaceSchema = z.object({
  label: z.string().trim().min(1, 'Label is required'),
  address: z.string().trim().min(3, 'Address is required'),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const searchDriversQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  dropLat: z.coerce.number().min(-90).max(90).optional(),
  dropLng: z.coerce.number().min(-180).max(180).optional(),
  tripType: z.enum(TRIP_TYPES).default('hourly'),
  startTime: z.string().min(1),
  expectedHours: z.coerce.number().min(0.5).max(72).default(2),
  sortBy: z.enum(['nearest', 'cheapest', 'best_match']).default('nearest'),
  maxTotalRupees: z.coerce.number().positive().optional(),
  maxDistanceKm: z.coerce.number().positive().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
});
