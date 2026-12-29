import { Router } from 'express';
import * as notificationController from '../controllers/notification.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/async-handler.util.js';

const router = Router();

router.use(authenticate);

router.get('/', asyncHandler(notificationController.listNotifications));
router.patch('/:notificationId/read', asyncHandler(notificationController.markRead));
router.post('/read-all', asyncHandler(notificationController.markAllRead));

export default router;
