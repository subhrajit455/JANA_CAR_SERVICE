import { z } from 'zod';

export const createAdvanceOrderSchema = z.object({
  bookingId: z.string().min(1, 'Booking ID is required'),
});

export const verifyRazorpayCheckoutSchema = z.object({
  bookingId: z.string().min(1, 'Booking ID is required'),
  razorpay_order_id: z.string().min(1, 'Razorpay Order ID is required'),
  razorpay_payment_id: z.string().min(1, 'Razorpay Payment ID is required'),
  razorpay_signature: z.string().min(1, 'Razorpay signature is required'),
});

export const recordRazorpayFailureSchema = z.object({
  bookingId: z.string().min(1, 'Booking ID is required'),
  orderId: z.string().min(1, 'Order ID is required'),
  paymentId: z.string().optional(),
  reason: z.string().trim().optional(),
});

export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required'),
});
