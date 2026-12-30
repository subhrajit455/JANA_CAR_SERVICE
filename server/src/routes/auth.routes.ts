import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { loginRateLimiter, otpRateLimiter } from '../middlewares/rate-limit.middleware.js';
import { uploadMiddleware } from '../middlewares/upload.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';
import {
  changePasswordSchema,
  customerRegisterSchema,
  driverRegisterSchema,
  loginSchema,
  sendOtpSchema,
  verifyOtpSchema,
} from '../validators/auth.validator.js';

const router = Router();

router.post(
  '/register/customer',
  validateBody(customerRegisterSchema),
  asyncHandler(authController.registerCustomer),
);

router.post(
  '/register/driver',
  uploadMiddleware.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'aadhaarDoc', maxCount: 1 },
    { name: 'panDoc', maxCount: 1 },
    { name: 'licenceDoc', maxCount: 1 },
  ]),
  validateBody(driverRegisterSchema),
  asyncHandler(authController.registerDriver),
);

router.post(
  '/login',
  loginRateLimiter,
  validateBody(loginSchema),
  asyncHandler(authController.login),
);

router.post(
  '/otp/send',
  otpRateLimiter,
  validateBody(sendOtpSchema),
  asyncHandler(authController.sendOtp),
);

router.post(
  '/otp/verify',
  otpRateLimiter,
  validateBody(verifyOtpSchema),
  asyncHandler(authController.verifyOtp),
);

router.post('/logout', asyncHandler(authController.logout));
router.post('/refresh', authenticate, asyncHandler(authController.refresh));
router.get('/me', authenticate, asyncHandler(authController.me));
router.post(
  '/change-password',
  authenticate,
  validateBody(changePasswordSchema),
  asyncHandler(authController.changePassword),
);

export default router;
