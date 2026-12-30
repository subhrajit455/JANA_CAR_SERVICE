import type { Request, Response } from 'express';
import { ENV } from '../config/env.js';
import { AUTH_COOKIE_NAME } from '../middlewares/auth.middleware.js';
import * as authService from '../services/auth.service.js';
import * as otpService from '../services/otp.service.js';
import { AppError, sendSuccess } from '../utils/response.util.js';

function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: ENV.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: ENV.NODE_ENV === 'production',
  });
}

export async function registerCustomer(req: Request, res: Response): Promise<Response> {
  const { user, token } = await authService.registerCustomer(req.body);
  setAuthCookie(res, token);
  return sendSuccess(res, { user, needsTermsAcceptance: false }, 201);
}

export async function registerDriver(req: Request, res: Response): Promise<Response> {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const photo = files?.photo?.[0]?.filename;
  const aadhaarDoc = files?.aadhaarDoc?.[0]?.filename;
  const panDoc = files?.panDoc?.[0]?.filename;
  const licenceDoc = files?.licenceDoc?.[0]?.filename;

  if (!photo || !aadhaarDoc || !panDoc || !licenceDoc) {
    throw new AppError(
      'Photo, Aadhaar, PAN, and Driving Licence documents are all required',
      400,
      'MISSING_DOCUMENTS',
    );
  }

  const { user, token } = await authService.registerDriver({
    ...req.body,
    photoPath: photo,
    aadhaarDocPath: aadhaarDoc,
    panDocPath: panDoc,
    licenceDocPath: licenceDoc,
  });
  setAuthCookie(res, token);
  return sendSuccess(res, { user, needsTermsAcceptance: false }, 201);
}

export async function login(req: Request, res: Response): Promise<Response> {
  const { identifier, password } = req.body as { identifier: string; password: string };
  const { user, token, needsTermsAcceptance } = await authService.loginUser(identifier, password);
  setAuthCookie(res, token);
  return sendSuccess(res, { user, needsTermsAcceptance });
}

export async function sendOtp(req: Request, res: Response): Promise<Response> {
  const { phone } = req.body as { phone: string };
  const result = await otpService.sendLoginOtp(phone);
  return sendSuccess(res, result);
}

export async function verifyOtp(req: Request, res: Response): Promise<Response> {
  const { phone, otp, name } = req.body as { phone: string; otp: string; name?: string };
  const { user, token, needsTermsAcceptance } = await otpService.verifyLoginOtp({
    phone,
    otp,
    name,
  });
  setAuthCookie(res, token);
  return sendSuccess(res, { user, needsTermsAcceptance });
}

export async function logout(_req: Request, res: Response): Promise<Response> {
  clearAuthCookie(res);
  return sendSuccess(res, { loggedOut: true });
}

export async function refresh(req: Request, res: Response): Promise<Response> {
  const data = await authService.refreshSession(req.user!.userId);
  setAuthCookie(res, data.token);
  return sendSuccess(res, {
    user: data.user,
    profile: data.profile,
    needsTermsAcceptance: data.needsTermsAcceptance,
  });
}

export async function me(req: Request, res: Response): Promise<Response> {
  const data = await authService.getCurrentUser(req.user!.userId);
  return sendSuccess(res, data);
}

export async function changePassword(req: Request, res: Response): Promise<Response> {
  const { currentPassword, newPassword } = req.body as {
    currentPassword: string;
    newPassword: string;
  };
  await authService.changePassword(req.user!.userId, currentPassword, newPassword);
  return sendSuccess(res, { updated: true });
}
