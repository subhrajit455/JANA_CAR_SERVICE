import { Router } from 'express';
import * as locationController from '../controllers/location.controller.js';
import { validateQuery } from '../middlewares/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';
import {
  reverseGeocodeQuerySchema,
  searchLocationsQuerySchema,
} from '../validators/location.validator.js';

const router = Router();

router.get(
  '/search',
  validateQuery(searchLocationsQuerySchema),
  asyncHandler(locationController.searchLocations),
);

router.get(
  '/reverse',
  validateQuery(reverseGeocodeQuerySchema),
  asyncHandler(locationController.reverseGeocode),
);

export default router;
