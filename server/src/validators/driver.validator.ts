import { z } from 'zod';

export const updateDriverPricingSchema = z.object({
  singleTripChargeRupees: z.coerce.number().min(0).max(50000),
  roundTripChargeRupees: z.coerce.number().min(0).max(50000),
  perKmRateRupees: z.coerce.number().min(0).max(1000).optional(),
  hourlyRateRupees: z.coerce.number().min(0).max(10000).optional(),
});

export const updateDriverAvailabilitySchema = z.object({
  isOnline: z.boolean(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export const updateDriverProfileSchema = z.object({
  name: z.string().trim().min(2).optional(),
  dob: z.string().optional(),
  upiId: z.string().trim().min(3).optional(),
  aadhaarNumber: z.string().trim().regex(/^\d{12}$/).optional(),
  panNumber: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/).optional(),
  licenceNumber: z.string().trim().min(6).optional(),
  licenceExpiry: z.string().optional(),
  house: z.string().trim().min(1).optional(),
  street: z.string().trim().min(1).optional(),
  area: z.string().trim().min(1).optional(),
  city: z.string().trim().min(1).optional(),
  district: z.string().trim().min(1).optional(),
  state: z.string().trim().min(1).optional(),
  pinCode: z.string().trim().regex(/^\d{6}$/).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export const updateDriverBankSchema = z.object({
  upiId: z.string().trim().min(3, 'Valid UPI ID is required').optional(),
  accountHolderName: z.string().trim().min(2, 'Account holder name is required'),
  bankName: z.string().trim().min(2, 'Bank name is required'),
  ifscCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid 11-character IFSC code'),
  accountNumber: z
    .string()
    .trim()
    .regex(/^\d{9,18}$/, 'Account number must be 9 to 18 digits'),
});

export const createPayoutRequestSchema = z.object({
  amountRupees: z.coerce.number().positive('Amount must be greater than zero').max(500000),
  method: z.enum(['upi', 'bank']),
  note: z.string().trim().max(240).optional(),
});

export const pingDriverLocationSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  bookingId: z.string().trim().min(1).optional(),
});
