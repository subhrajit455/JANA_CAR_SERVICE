import type { Request, Response } from 'express';
import * as notificationService from '../services/notification.service.js';
import { sendSuccess } from '../utils/response.util.js';

export async function listNotifications(req: Request, res: Response): Promise<Response> {
  const data = await notificationService.getUserNotifications(req.user!.userId);
  return sendSuccess(res, data);
}

export async function markRead(req: Request, res: Response): Promise<Response> {
  const updated = await notificationService.markNotificationRead(
    req.user!.userId,
    String(req.params.notificationId),
  );
  return sendSuccess(res, updated);
}

export async function markAllRead(req: Request, res: Response): Promise<Response> {
  await notificationService.markAllNotificationsRead(req.user!.userId);
  return sendSuccess(res, { markedAll: true });
}
