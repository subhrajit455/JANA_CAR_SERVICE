import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { ENV } from '../config/env.js';
import { CustomerProfileModel } from '../models/customer-profile.model.js';
import { DriverProfileModel } from '../models/driver-profile.model.js';
import { TermsModel } from '../models/terms.model.js';
import { UserModel } from '../models/user.model.js';
import { encryptSensitive, maskAadhaar, maskPan } from '../utils/crypto.util.js';
import { AppError } from '../utils/response.util.js';
import { notifyAdmins } from './notification.service.js';
import { acceptCurrentTerms, hasAcceptedCurrentTerms } from './terms.service.js';

export function signAuthToken(userId: string, role: string): string {
  return jwt.sign({ userId, role }, ENV.JWT_SECRET, {
    expiresIn: ENV.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export async function registerCustomer(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
  defaultAddress?: string;
  acceptedTerms?: boolean | string;
}) {
  const existing = await UserModel.findOne({
    $or: [{ email: input.email.toLowerCase() }, { phone: input.phone }],
  }).lean();

  if (existing) {
    throw new AppError('Email or phone already registered', 409, 'DUPLICATE_USER');
  }

  const activeTerms = await TermsModel.findOne({ audience: 'customer', isActive: true }).lean();
  const termsAccepted = input.acceptedTerms === true || input.acceptedTerms === 'true';
  if (activeTerms && !termsAccepted && input.acceptedTerms !== undefined) {
    throw new AppError('You must accept the current Terms & Conditions', 400, 'TERMS_REQUIRED');
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const session = await mongoose.startSession();
  let createdUserId = '';

  try {
    session.startTransaction();
    const [user] = await UserModel.create(
      [
        {
          name: input.name,
          email: input.email.toLowerCase(),
          phone: input.phone,
          passwordHash,
          role: 'customer',
        },
      ],
      { session },
    );
    if (!user) throw new AppError('Failed to create user', 500, 'USER_CREATE_ERROR');
    createdUserId = String(user._id);

    await CustomerProfileModel.create(
      [
        {
          userId: user._id,
          defaultAddress: input.defaultAddress,
        },
      ],
      { session },
    );

    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  if (activeTerms && (termsAccepted || input.acceptedTerms === undefined)) {
    await acceptCurrentTerms(createdUserId, 'customer', String(activeTerms._id));
  }

  const user = await UserModel.findById(createdUserId).lean();
  const token = signAuthToken(createdUserId, 'customer');
  return { user, token };
}

export async function registerDriver(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
  dob: string;
  aadhaarNumber: string;
  panNumber: string;
  licenceNumber: string;
  licenceExpiry: string;
  house: string;
  street: string;
  area: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
  lat: number;
  lng: number;
  upiId: string;
  singleTripChargeRupees: number;
  roundTripChargeRupees: number;
  photoPath: string;
  aadhaarDocPath: string;
  panDocPath: string;
  licenceDocPath: string;
  acceptedTerms?: boolean | string;
}) {
  const existing = await UserModel.findOne({
    $or: [{ email: input.email.toLowerCase() }, { phone: input.phone }],
  }).lean();

  if (existing) {
    throw new AppError('Email or phone already registered', 409, 'DUPLICATE_USER');
  }

  const activeTerms = await TermsModel.findOne({ audience: 'driver', isActive: true }).lean();
  const termsAccepted = input.acceptedTerms === true || input.acceptedTerms === 'true';
  if (activeTerms && !termsAccepted) {
    throw new AppError(
      'You must accept the current Driver Partner Terms & Conditions',
      400,
      'TERMS_REQUIRED',
    );
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const session = await mongoose.startSession();
  let createdUserId = '';

  try {
    session.startTransaction();
    const [user] = await UserModel.create(
      [
        {
          name: input.name,
          email: input.email.toLowerCase(),
          phone: input.phone,
          passwordHash,
          role: 'driver',
        },
      ],
      { session },
    );
    if (!user) throw new AppError('Failed to create user', 500, 'USER_CREATE_ERROR');
    createdUserId = String(user._id);

    await DriverProfileModel.create(
      [
        {
          userId: user._id,
          dob: new Date(input.dob),
          photoPath: input.photoPath,
          aadhaarEncrypted: encryptSensitive(input.aadhaarNumber),
          aadhaarMasked: maskAadhaar(input.aadhaarNumber),
          panEncrypted: encryptSensitive(input.panNumber),
          panMasked: maskPan(input.panNumber),
          licenceNumber: input.licenceNumber.toUpperCase(),
          licenceExpiry: new Date(input.licenceExpiry),
          documents: {
            aadhaarDocPath: input.aadhaarDocPath,
            panDocPath: input.panDocPath,
            licenceDocPath: input.licenceDocPath,
          },
          address: {
            house: input.house,
            street: input.street,
            area: input.area,
            city: input.city,
            district: input.district,
            state: input.state,
            pinCode: input.pinCode,
          },
          location: {
            type: 'Point',
            coordinates: [input.lng, input.lat],
          },
          upiId: input.upiId,
          singleTripChargePaise: Math.round(input.singleTripChargeRupees * 100),
          roundTripChargePaise: Math.round(input.roundTripChargeRupees * 100),
          registrationStep: 6,
          status: 'pending',
          isOnline: false,
        },
      ],
      { session },
    );

    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  if (activeTerms) {
    await acceptCurrentTerms(createdUserId, 'driver', String(activeTerms._id));
  }

  await notifyAdmins({
    title: 'New Driver Application',
    message: `${input.name} (${input.phone}) applied to join Jana Car Service.`,
    type: 'new_driver',
  });

  const user = await UserModel.findById(createdUserId).lean();
  const token = signAuthToken(createdUserId, 'driver');
  return { user, token };
}

export async function loginUser(identifier: string, password: string) {
  const normalized = identifier.trim().toLowerCase();
  const user = await UserModel.findOne({
    $or: [{ email: normalized }, { phone: identifier.trim() }],
  }).select('+passwordHash');

  if (!user) {
    throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  if (user.isBlocked) {
    throw new AppError('Your account has been blocked by admin', 403, 'ACCOUNT_BLOCKED');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');
  }

  const token = signAuthToken(String(user._id), user.role);
  const needsTermsAcceptance =
    user.role === 'admin'
      ? false
      : !(await hasAcceptedCurrentTerms(String(user._id), user.role));
  const safeUser = {
    _id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isBlocked: user.isBlocked,
    mustChangePassword: user.mustChangePassword,
  };

  return { user: safeUser, token, needsTermsAcceptance };
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const user = await UserModel.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('User not found', 404, 'NOT_FOUND');
  }

  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) {
    throw new AppError('Current password is incorrect', 400, 'INVALID_PASSWORD');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  user.mustChangePassword = false;
  await user.save();
}

export async function getCurrentUser(userId: string) {
  const user = await UserModel.findById(userId).lean();
  if (!user) {
    throw new AppError('User not found', 404, 'NOT_FOUND');
  }

  const needsTermsAcceptance =
    user.role === 'admin'
      ? false
      : !(await hasAcceptedCurrentTerms(userId, user.role));

  if (user.role === 'driver') {
    const profile = await DriverProfileModel.findOne({ userId }).lean();
    return { user, profile, needsTermsAcceptance };
  }

  if (user.role === 'customer') {
    const profile = await CustomerProfileModel.findOne({ userId }).lean();
    return { user, profile, needsTermsAcceptance };
  }

  return { user, profile: null, needsTermsAcceptance: false };
}

export async function refreshSession(userId: string) {
  const data = await getCurrentUser(userId);
  const token = signAuthToken(userId, data.user.role);
  return { ...data, token };
}
