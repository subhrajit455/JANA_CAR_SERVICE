import type { DriverDocumentKey } from '../constants/enums.js';
import { DriverProfileModel, type IDriverProfile } from '../models/driver-profile.model.js';
import { UserModel } from '../models/user.model.js';
import { encryptSensitive, maskAadhaar, maskPan } from '../utils/crypto.util.js';
import { AppError } from '../utils/response.util.js';

function resetDocumentVerification(profile: IDriverProfile, key: DriverDocumentKey): void {
  profile.documentVerifications = {
    ...(profile.documentVerifications ?? {}),
    [key]: { status: 'pending' },
  };
}

export async function getDriverOwnProfile(userId: string) {
  const [user, profile] = await Promise.all([
    UserModel.findById(userId).lean(),
    DriverProfileModel.findOne({ userId }).lean(),
  ]);

  if (!user || !profile) {
    throw new AppError('Driver profile not found', 404, 'NOT_FOUND');
  }

  return { user, profile };
}

export async function updateDriverPricing(
  userId: string,
  singleTripChargeRupees: number,
  roundTripChargeRupees: number,
) {
  const profile = await DriverProfileModel.findOne({ userId });
  if (!profile) {
    throw new AppError('Driver profile not found', 404, 'NOT_FOUND');
  }

  profile.singleTripChargePaise = Math.round(singleTripChargeRupees * 100);
  profile.roundTripChargePaise = Math.round(roundTripChargeRupees * 100);
  await profile.save();
  return profile;
}

export async function updateDriverAvailability(
  userId: string,
  isOnline: boolean,
  lat?: number,
  lng?: number,
) {
  const profile = await DriverProfileModel.findOne({ userId });
  if (!profile) {
    throw new AppError('Driver profile not found', 404, 'NOT_FOUND');
  }

  if (isOnline && profile.status !== 'approved') {
    throw new AppError(
      'Only approved drivers can go online',
      403,
      'DRIVER_NOT_APPROVED',
    );
  }

  profile.isOnline = isOnline;
  if (lat !== undefined && lng !== undefined) {
    profile.location = {
      type: 'Point',
      coordinates: [lng, lat],
    };
  }
  await profile.save();
  return profile;
}

export async function updateDriverProfile(
  userId: string,
  input: {
    name?: string;
    dob?: string;
    upiId?: string;
    aadhaarNumber?: string;
    panNumber?: string;
    licenceNumber?: string;
    licenceExpiry?: string;
    house?: string;
    street?: string;
    area?: string;
    city?: string;
    district?: string;
    state?: string;
    pinCode?: string;
    lat?: number;
    lng?: number;
    photoPath?: string;
    aadhaarDocPath?: string;
    panDocPath?: string;
    licenceDocPath?: string;
  },
) {
  const [user, profile] = await Promise.all([
    UserModel.findById(userId),
    DriverProfileModel.findOne({ userId }),
  ]);

  if (!user || !profile) {
    throw new AppError('Driver profile not found', 404, 'NOT_FOUND');
  }

  if (input.name) {
    user.name = input.name;
    await user.save();
  }

  let identityChanged = false;

  if (input.dob) profile.dob = new Date(input.dob);
  if (input.upiId) profile.upiId = input.upiId;
  if (input.photoPath) {
    profile.photoPath = input.photoPath;
    resetDocumentVerification(profile, 'photo');
  }

  if (input.aadhaarNumber) {
    profile.aadhaarEncrypted = encryptSensitive(input.aadhaarNumber);
    profile.aadhaarMasked = maskAadhaar(input.aadhaarNumber);
    resetDocumentVerification(profile, 'aadhaar');
    identityChanged = true;
  }
  if (input.panNumber) {
    profile.panEncrypted = encryptSensitive(input.panNumber);
    profile.panMasked = maskPan(input.panNumber);
    resetDocumentVerification(profile, 'pan');
    identityChanged = true;
  }
  if (input.licenceNumber) {
    profile.licenceNumber = input.licenceNumber.toUpperCase();
    resetDocumentVerification(profile, 'licence');
    identityChanged = true;
  }
  if (input.licenceExpiry) {
    profile.licenceExpiry = new Date(input.licenceExpiry);
    resetDocumentVerification(profile, 'licence');
    identityChanged = true;
  }
  if (input.aadhaarDocPath) {
    profile.documents.aadhaarDocPath = input.aadhaarDocPath;
    resetDocumentVerification(profile, 'aadhaar');
    identityChanged = true;
  }
  if (input.panDocPath) {
    profile.documents.panDocPath = input.panDocPath;
    resetDocumentVerification(profile, 'pan');
    identityChanged = true;
  }
  if (input.licenceDocPath) {
    profile.documents.licenceDocPath = input.licenceDocPath;
    resetDocumentVerification(profile, 'licence');
    identityChanged = true;
  }

  if (input.house) profile.address.house = input.house;
  if (input.street) profile.address.street = input.street;
  if (input.area) profile.address.area = input.area;
  if (input.city) profile.address.city = input.city;
  if (input.district) profile.address.district = input.district;
  if (input.state) profile.address.state = input.state;
  if (input.pinCode) profile.address.pinCode = input.pinCode;

  if (input.lat !== undefined && input.lng !== undefined) {
    profile.location = { type: 'Point', coordinates: [input.lng, input.lat] };
  }

  if (identityChanged) {
    profile.status = 'pending';
    profile.isOnline = false;
    profile.rejectionReason = undefined;
  }

  await profile.save();
  return { user, profile, requiresReapproval: identityChanged };
}
