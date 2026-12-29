import { z } from 'zod';

export const createAdvanceOrderSchema = z.object({
  bookingId: z.string().min(1, 'Booking ID is required'),
});

export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required'),
});
