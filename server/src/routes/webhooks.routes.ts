import { Router } from 'express';
import * as paymentController from '../controllers/payment.controller.js';
import { asyncHandler } from '../utils/async-handler.util.js';

const router = Router();

router.post('/razorpay', asyncHandler(paymentController.razorpayWebhook));

export default router;
