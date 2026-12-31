import { Router } from 'express';
import * as driverController from '../controllers/driver.controller.js';
import { authenticate, requireRole } from '../middlewares/auth.middleware.js';
import { uploadMiddleware } from '../middlewares/upload.middleware.js';
import { validateBody } from '../middlewares/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';
import {
  createPayoutRequestSchema,
  pingDriverLocationSchema,
  updateDriverAvailabilitySchema,
  updateDriverBankSchema,
  updateDriverPricingSchema,
  updateDriverProfileSchema,
} from '../validators/driver.validator.js';

const router = Router();

router.use(authenticate, requireRole('driver'));

router.get('/profile', asyncHandler(driverController.getProfile));
router.patch(
  '/profile',
  uploadMiddleware.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'aadhaarDoc', maxCount: 1 },
    { name: 'panDoc', maxCount: 1 },
    { name: 'licenceDoc', maxCount: 1 },
  ]),
  validateBody(updateDriverProfileSchema),
  asyncHandler(driverController.updateProfile),
);

router.patch(
  '/pricing',
  validateBody(updateDriverPricingSchema),
  asyncHandler(driverController.updatePricing),
);

router.patch(
  '/bank-details',
  validateBody(updateDriverBankSchema),
  asyncHandler(driverController.updateBankDetails),
);

router.patch(
  '/availability',
  validateBody(updateDriverAvailabilitySchema),
  asyncHandler(driverController.updateAvailability),
);

router.patch(
  '/location',
  validateBody(pingDriverLocationSchema),
  asyncHandler(driverController.pingLocation),
);

router.get('/ledger', asyncHandler(driverController.getLedger));
router.get('/ledger/export', asyncHandler(driverController.exportLedgerCsv));
router.get('/payout-requests', asyncHandler(driverController.listPayoutRequests));
router.post(
  '/payout-requests',
  validateBody(createPayoutRequestSchema),
  asyncHandler(driverController.createPayoutRequest),
);

export default router;
