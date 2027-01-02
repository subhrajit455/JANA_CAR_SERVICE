import { z } from 'zod';
import {
  BALANCE_PAYMENT_MODES,
  BOOKING_STATUSES,
  DOCUMENT_VERIFICATION_STATUSES,
  MARKUP_TYPES,
  SETTLEMENT_DIRECTIONS,
  SETTLEMENT_MODES,
  TERMS_AUDIENCES,
} from '../constants/enums.js';

export const adminCreateDriverSchema = z.object({
  name: z.string().trim().min(2),
  email: z.string().trim().email(),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/),
  dob: z.string().min(1),
  aadhaarNumber: z.string().trim().regex(/^\d{12}$/),
  panNumber: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/),
  licenceNumber: z.string().trim().min(6),
  licenceExpiry: z.string().min(1),
  house: z.string().trim().min(1),
  street: z.string().trim().min(1),
  area: z.string().trim().min(1),
  city: z.string().trim().min(1),
  district: z.string().trim().min(1),
  state: z.string().trim().min(1),
  pinCode: z.string().trim().regex(/^\d{6}$/),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  upiId: z.string().trim().min(3).default('driver@okaxis'),
  singleTripChargeRupees: z.coerce.number().min(0).default(500),
  roundTripChargeRupees: z.coerce.number().min(0).default(900),
  perKmRateRupees: z.coerce.number().min(0).max(500).optional(),
  hourlyRateRupees: z.coerce.number().min(0).max(10000).optional(),
});

export const adminRejectDriverSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required'),
});

export const adminSettlementSchema = z.object({
  driverId: z.string().min(1),
  direction: z.enum(SETTLEMENT_DIRECTIONS),
  amountRupees: z.coerce.number().positive(),
  mode: z.enum(SETTLEMENT_MODES),
  reference: z.string().trim().min(3),
  settledDate: z.string().min(1),
  note: z.string().trim().optional(),
});

export const adminUpdateSettingsSchema = z.object({
  markupType: z.enum(MARKUP_TYPES).optional(),
  markupValue: z.coerce.number().min(0).optional(),
  hourlyRatePaise: z.coerce.number().min(1000).optional(),
  minimumHours: z.coerce.number().min(1).max(24).optional(),
  extraHourRatePaise: z.coerce.number().min(0).optional(),
  perKmRatePaise: z.coerce.number().min(0).max(50000).optional(),
  advancePercent: z.coerce.number().min(10).max(20).optional(),
  driverResponseMinutes: z.coerce.number().min(1).max(60).optional(),
  freeCancelHoursBeforePickup: z.coerce.number().min(0).max(48).optional(),
  searchRadiusKm: z.coerce.number().min(1).max(200).optional(),
  adminUpiId: z.string().trim().min(3).optional(),
  adminUpiName: z.string().trim().min(2).optional(),
});

export const adminPublishTermsSchema = z.object({
  audience: z.enum(TERMS_AUDIENCES),
  title: z.string().trim().min(3),
  content: z.string().trim().min(10),
});

export const adminBroadcastSchema = z.object({
  audience: z.enum(['all', 'customer', 'driver']),
  title: z.string().trim().min(3),
  message: z.string().trim().min(5),
});

export const adminUpdateDriverSchema = z.object({
  upiId: z.string().trim().min(3).optional(),
  singleTripChargeRupees: z.coerce.number().min(0).max(50000).optional(),
  roundTripChargeRupees: z.coerce.number().min(0).max(50000).optional(),
  perKmRateRupees: z.coerce.number().min(0).max(500).optional(),
  hourlyRateRupees: z.coerce.number().min(0).max(10000).optional(),
  licenceExpiry: z.string().optional(),
});

export const adminProcessPayoutRequestSchema = z.object({
  mode: z.enum(SETTLEMENT_MODES).optional(),
  amountRupees: z.coerce.number().positive().optional(),
  reference: z.string().trim().min(3, 'Settlement reference / UTR is required'),
  settledDate: z.string().optional(),
  note: z.string().trim().max(240).optional(),
});

export const adminRejectPayoutRequestSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required').max(240),
});

export const adminUpdateBookingStatusSchema = z
  .object({
    status: z.enum(BOOKING_STATUSES),
    reason: z.string().trim().min(3, 'Reason must be at least 3 characters').optional(),
    balanceMode: z.enum(BALANCE_PAYMENT_MODES).optional(),
  })
  .superRefine((val, ctx) => {
    if (['CANCELLED', 'REJECTED', 'REFUNDED'].includes(val.status) && !val.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: `Reason is required when changing booking status to ${val.status}`,
      });
    }
  });

export const adminCancelBookingSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required'),
});

export const adminUpdateDocumentStatusSchema = z
  .object({
    status: z.enum(DOCUMENT_VERIFICATION_STATUSES),
    rejectionReason: z.string().trim().min(3, 'Rejection reason must be at least 3 characters').optional(),
    reason: z.string().trim().min(3, 'Reason must be at least 3 characters').optional(),
  })
  .superRefine((val, ctx) => {
    if (val.status === 'rejected' && !val.rejectionReason && !val.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rejectionReason'],
        message: 'Rejection reason is required when marking a document as rejected',
      });
    }
  });
