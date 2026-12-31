import { Router } from 'express';
import * as customerController from '../controllers/customer.controller.js';
import { authenticate, requireRole } from '../middlewares/auth.middleware.js';
import { uploadMiddleware } from '../middlewares/upload.middleware.js';
import { validateBody, validateQuery } from '../middlewares/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';
import {
  carSchema,
  savedPlaceSchema,
  searchDriversQuerySchema,
  updateCustomerProfileSchema,
} from '../validators/customer.validator.js';

const router = Router();

router.get('/settings', authenticate, asyncHandler(customerController.getPublicSettings));

router.use(authenticate, requireRole('customer'));

router.get('/profile', asyncHandler(customerController.getProfile));
router.patch(
  '/profile',
  uploadMiddleware.single('photo'),
  validateBody(updateCustomerProfileSchema),
  asyncHandler(customerController.updateProfile),
);

router.get('/cars', asyncHandler(customerController.listCars));
router.post(
  '/cars',
  uploadMiddleware.fields([
    { name: 'photos', maxCount: 3 },
    { name: 'photo', maxCount: 1 },
  ]),
  validateBody(carSchema),
  asyncHandler(customerController.createCar),
);
router.put(
  '/cars/:carId',
  uploadMiddleware.fields([
    { name: 'photos', maxCount: 3 },
    { name: 'photo', maxCount: 1 },
  ]),
  validateBody(carSchema),
  asyncHandler(customerController.updateCar),
);
router.delete('/cars/:carId', asyncHandler(customerController.deleteCar));

router.get('/saved-places', asyncHandler(customerController.listSavedPlaces));
router.post(
  '/saved-places',
  validateBody(savedPlaceSchema),
  asyncHandler(customerController.createSavedPlace),
);
router.delete('/saved-places/:placeId', asyncHandler(customerController.deleteSavedPlace));

router.get(
  '/search-drivers',
  validateQuery(searchDriversQuerySchema),
  asyncHandler(customerController.searchDrivers),
);

router.get('/drivers/:driverId', asyncHandler(customerController.getDriverDetails));

export default router;
