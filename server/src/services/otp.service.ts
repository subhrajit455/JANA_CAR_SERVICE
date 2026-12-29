import crypto from 'node:crypto';
import { ENV } from '../config/env.js';
import {
  CASH_OTP_EXPIRY_MINUTES,
  LOGIN_OTP_EXPIRY_MINUTES,
  MAX_OTP_ATTEMPTS,
} from '../constants/enums.js';
import { CustomerProfileModel } from '../models/customer-profile.model.js';
import { OtpModel } from '../models/otp.model.js';
import { UserModel } from '../models/user.model.js';
import { AppError } from '../utils/response.util.js';
import { signAuthToken } from './auth.service.js';
import { notifyUser } from './notification.service.js';
import { hasAcceptedCurrentTerms } from './terms.service.js';

function hashOtp(otp: string, phone: string): string {
  return crypto
    .createHmac('sha256', ENV.JWT_SECRET)
    .update(`${phone}:${otp}`)
    .digest('hex');
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

function assertSmsProviderConfigured(): void {
  if (ENV.NODE_ENV === 'production' && ENV.SMS_PROVIDER === 'mock') {
    throw new AppError('Mock SMS provider cannot be used in production', 500, 'SMS_CONFIG_ERROR');
  }
  if (ENV.SMS_PROVIDER === 'disabled') {
    throw new AppError('SMS service is disabled', 503, 'SMS_DISABLED');
  }
}

export async function sendLoginOtp(phone: string) {
  assertSmsProviderConfigured();

  const existingUser = await UserModel.findOne({ phone }).lean();
  if (existingUser && existingUser.role !== 'customer') {
    throw new AppError(
      'Mobile OTP login is only for customers. Drivers and admins must sign in with password.',
      403,
      'ROLE_OTP_NOT_ALLOWED',
    );
  }
  if (existingUser?.isBlocked) {
    throw new AppError('Your account has been blocked by admin', 403, 'ACCOUNT_BLOCKED');
  }

  const otp = generateSixDigitOtp();
  const expiresAt = new Date(Date.now() + LOGIN_OTP_EXPIRY_MINUTES * 60 * 1000);

  await OtpModel.updateMany(
    { phone, purpose: 'login', usedAt: { $exists: false } },
    { $set: { usedAt: new Date() } },
  );

  await OtpModel.create({
    phone,
    purpose: 'login',
    otpHash: hashOtp(otp, phone),
    attempts: 0,
    expiresAt,
  });

  const isMockDemo = ENV.NODE_ENV !== 'production' && ENV.SMS_PROVIDER === 'mock';
  return {
    sent: true,
    expiresInSeconds: LOGIN_OTP_EXPIRY_MINUTES * 60,
    ...(isMockDemo ? { demoOtp: otp } : {}),
  };
}

export async function verifyLoginOtp(params: {
  phone: string;
  otp: string;
  name?: string;
}) {
  const record = await OtpModel.findOne({
    phone: params.phone,
    purpose: 'login',
    usedAt: { $exists: false },
  }).sort({ createdAt: -1 });

  if (!record) {
    throw new AppError('No active OTP found. Please request a new OTP.', 400, 'OTP_NOT_FOUND');
  }

  if (new Date() > record.expiresAt) {
    throw new AppError('OTP has expired. Please request a new one.', 400, 'OTP_EXPIRED');
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    throw new AppError('Maximum OTP attempts exceeded', 429, 'OTP_MAX_ATTEMPTS');
  }

  const expectedHash = hashOtp(params.otp, params.phone);
  if (record.otpHash !== expectedHash) {
    record.attempts += 1;
    await record.save();
    throw new AppError(
      `Invalid OTP (${MAX_OTP_ATTEMPTS - record.attempts} attempts remaining)`,
      400,
      'INVALID_OTP',
    );
  }

  record.usedAt = new Date();
  await record.save();

  let user = await UserModel.findOne({ phone: params.phone });
  if (!user) {
    const cleanName = params.name?.trim() || `Customer ${params.phone.slice(-4)}`;
    user = await UserModel.create({
      name: cleanName,
      email: `customer_${params.phone}@otp.janacar.local`,
      phone: params.phone,
      passwordHash: crypto.randomBytes(16).toString('hex'),
      role: 'customer',
    });
    await CustomerProfileModel.create({ userId: user._id });
  } else if (user.role !== 'customer') {
    throw new AppError('Mobile OTP login is only for customers', 403, 'ROLE_OTP_NOT_ALLOWED');
  } else if (user.isBlocked) {
    throw new AppError('Your account has been blocked by admin', 403, 'ACCOUNT_BLOCKED');
  }

  const token = signAuthToken(String(user._id), 'customer');
  const acceptedCurrentTerms = await hasAcceptedCurrentTerms(String(user._id), 'customer');

  return {
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      isBlocked: user.isBlocked,
      mustChangePassword: user.mustChangePassword,
    },
    token,
    needsTermsAcceptance: !acceptedCurrentTerms,
  };
}

export async function sendCashCollectionOtp(params: {
  bookingId: string;
  bookingCode: string;
  customerId: string;
  phone: string;
  amountPaise: number;
}) {
  assertSmsProviderConfigured();

  const otp = generateSixDigitOtp();
  const expiresAt = new Date(Date.now() + CASH_OTP_EXPIRY_MINUTES * 60 * 1000);

  await OtpModel.updateMany(
    { bookingId: params.bookingId, purpose: 'cash', usedAt: { $exists: false } },
    { $set: { usedAt: new Date() } },
  );

  await OtpModel.create({
    phone: params.phone,
    bookingId: params.bookingId,
    purpose: 'cash',
    otpHash: hashOtp(otp, params.phone),
    attempts: 0,
    expiresAt,
  });

  await notifyUser({
    userId: params.customerId,
    title: 'Cash Payment Confirmation OTP',
    message: `Your OTP to confirm ₹${(params.amountPaise / 100).toFixed(2)} cash payment for ${params.bookingCode} is ${otp}. Valid for 5 minutes.`,
    type: 'payment_received',
    bookingId: params.bookingId,
  });

  const isMockDemo = ENV.NODE_ENV !== 'production' && ENV.SMS_PROVIDER === 'mock';
  return {
    sent: true,
    expiresInSeconds: CASH_OTP_EXPIRY_MINUTES * 60,
    ...(isMockDemo ? { demoOtp: otp } : {}),
  };
}

export async function verifyCashCollectionOtp(params: {
  bookingId: string;
  phone: string;
  otp: string;
}) {
  const record = await OtpModel.findOne({
    bookingId: params.bookingId,
    purpose: 'cash',
    usedAt: { $exists: false },
  }).sort({ createdAt: -1 });

  if (!record) {
    throw new AppError(
      'No active cash OTP found. Tap "Cash Received" first to send OTP to customer.',
      400,
      'OTP_NOT_FOUND',
    );
  }

  if (new Date() > record.expiresAt) {
    throw new AppError('Cash OTP has expired. Request a new OTP.', 400, 'OTP_EXPIRED');
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    throw new AppError('Maximum cash OTP attempts exceeded', 429, 'OTP_MAX_ATTEMPTS');
  }

  const expectedHash = hashOtp(params.otp, params.phone);
  if (record.otpHash !== expectedHash) {
    record.attempts += 1;
    await record.save();
    throw new AppError(
      `Invalid Cash OTP (${MAX_OTP_ATTEMPTS - record.attempts} attempts remaining)`,
      400,
      'INVALID_OTP',
    );
  }

  record.usedAt = new Date();
  await record.save();
}
