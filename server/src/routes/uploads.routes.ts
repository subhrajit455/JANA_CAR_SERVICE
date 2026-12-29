import { Router } from 'express';
import * as uploadController from '../controllers/upload.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';

const router = Router();

router.get('/:filename', authenticate, asyncHandler(uploadController.servePrivateUpload));

export default router;
