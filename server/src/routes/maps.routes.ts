import { Router } from 'express';
import * as mapController from '../controllers/map.controller.js';
import { mapsRateLimiter } from '../middlewares/rate-limit.middleware.js';
import { validateBody, validateQuery } from '../middlewares/validate.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';
import {
  autocompleteQuerySchema,
  mapReverseGeocodeQuerySchema,
  mapRouteBodySchema,
} from '../validators/map.validator.js';

const router = Router();

router.use(mapsRateLimiter);

router.get(
  '/autocomplete',
  validateQuery(autocompleteQuerySchema),
  asyncHandler(mapController.autocomplete),
);

router.get(
  '/reverse-geocode',
  validateQuery(mapReverseGeocodeQuerySchema),
  asyncHandler(mapController.reverseGeocode),
);

router.post(
  '/route',
  validateBody(mapRouteBodySchema),
  asyncHandler(mapController.calculateRoute),
);

export default router;
