import { Router } from 'express';
import * as termsController from '../controllers/terms.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';

const router = Router();

router.get('/status/me', authenticate, asyncHandler(termsController.getMyTermsStatus));
router.post('/accept', authenticate, asyncHandler(termsController.acceptTerms));
router.get('/:audience', asyncHandler(termsController.getPublicTerms));

export default router;
