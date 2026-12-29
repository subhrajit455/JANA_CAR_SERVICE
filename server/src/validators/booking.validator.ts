import { z } from 'zod';
import { TRIP_TYPES } from '../constants/enums.js';

export const createBookingSchema = z.object({
  driverId: z.string().min(1, 'Driver is required'),
  carId: z.string().min(1, 'Car is required'),
  tripType: z.enum(TRIP_TYPES).default('hourly'),
  pickupAddress: z.string().trim().min(3, 'Pickup address is required'),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  dropAddress: z.string().trim().min(3, 'Drop address is required'),
  dropLat: z.coerce.number().min(-90).max(90),
  dropLng: z.coerce.number().min(-180).max(180),
  startTime: z.string().min(1, 'Start time is required'),
  expectedHours: z.coerce.number().min(1).max(72).default(2),
});

export const rejectBookingSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required'),
});

export const startTripSchema = z.object({
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
});

export const cashConfirmSchema = z.object({
  otp: z.string().trim().regex(/^\d{6}$/, 'Cash OTP must be 6 digits'),
});

export const liveLocationSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required'),
});

export const createReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});
