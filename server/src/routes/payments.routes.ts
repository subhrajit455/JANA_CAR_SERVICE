import { Router } from 'express';
import * as paymentController from '../controllers/payment.controller.js';
import { authenticate, requireRole } from '../middlewares/auth.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';
import {
  createAdvanceOrderSchema,
  recordRazorpayFailureSchema,
  verifyRazorpayCheckoutSchema,
} from '../validators/payment.validator.js';

const router = Router();

router.use(authenticate);

router.post(
  '/orders',
  requireRole('customer'),
  validateBody(createAdvanceOrderSchema),
  asyncHandler(paymentController.createOrder),
);

router.post(
  '/verify',
  requireRole('customer'),
  validateBody(verifyRazorpayCheckoutSchema),
  asyncHandler(paymentController.verifyCheckout),
);

router.post(
  '/failed',
  requireRole('customer'),
  validateBody(recordRazorpayFailureSchema),
  asyncHandler(paymentController.recordFailure),
);

router.post(
  '/:paymentId/verify',
  requireRole('admin'),
  asyncHandler(paymentController.verifyByAdmin),
);

router.post(
  '/:paymentId/refund-done',
  requireRole('admin'),
  asyncHandler(paymentController.markRefundDone),
);

router.post(
  '/:paymentId/retry-refund',
  requireRole('admin'),
  asyncHandler(paymentController.retryRefund),
);

export default router;
