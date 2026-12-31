import { Router } from 'express';
import * as bookingController from '../controllers/booking.controller.js';
import { authenticate, requireRole } from '../middlewares/auth.middleware.js';
import { otpRateLimiter } from '../middlewares/rate-limit.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';
import {
  cancelBookingSchema,
  cashConfirmSchema,
  createBookingSchema,
  createReviewSchema,
  liveLocationSchema,
  rejectBookingSchema,
  startTripSchema,
} from '../validators/booking.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', requireRole('customer', 'driver'), asyncHandler(bookingController.listMyBookings));
router.get(
  '/:bookingId',
  requireRole('customer', 'driver', 'admin'),
  asyncHandler(bookingController.getBookingDetail),
);

router.post(
  '/',
  requireRole('customer'),
  validateBody(createBookingSchema),
  asyncHandler(bookingController.createBooking),
);

router.post(
  '/:bookingId/accept',
  requireRole('driver'),
  asyncHandler(bookingController.acceptBooking),
);

router.post(
  '/:bookingId/reject',
  requireRole('driver'),
  validateBody(rejectBookingSchema),
  asyncHandler(bookingController.rejectBooking),
);

router.post(
  '/:bookingId/arriving',
  requireRole('driver'),
  asyncHandler(bookingController.driverArriving),
);

router.patch(
  '/:bookingId/location',
  requireRole('driver'),
  validateBody(liveLocationSchema),
  asyncHandler(bookingController.updateLiveLocation),
);

router.post(
  '/:bookingId/start',
  requireRole('driver'),
  otpRateLimiter,
  validateBody(startTripSchema),
  asyncHandler(bookingController.startTrip),
);

router.post(
  '/:bookingId/end',
  requireRole('driver'),
  asyncHandler(bookingController.endTrip),
);

router.post(
  '/:bookingId/cash/initiate',
  requireRole('driver'),
  asyncHandler(bookingController.initiateCash),
);

router.post(
  '/:bookingId/cash/confirm',
  requireRole('driver'),
  otpRateLimiter,
  validateBody(cashConfirmSchema),
  asyncHandler(bookingController.confirmCash),
);

router.post(
  '/:bookingId/qr/confirm',
  requireRole('driver'),
  asyncHandler(bookingController.confirmQr),
);

router.post(
  '/:bookingId/cancel',
  requireRole('customer', 'admin'),
  validateBody(cancelBookingSchema),
  asyncHandler(bookingController.cancelBooking),
);

router.post(
  '/:bookingId/cancel-request',
  requireRole('customer'),
  validateBody(cancelBookingSchema),
  asyncHandler(bookingController.requestCancellation),
);

router.post(
  '/:bookingId/review',
  requireRole('customer'),
  validateBody(createReviewSchema),
  asyncHandler(bookingController.submitReview),
);

export default router;
