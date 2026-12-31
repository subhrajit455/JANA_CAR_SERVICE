// import { DriverProfileModel } from '../models/driver-profile.model.js';
import { LedgerEntryModel } from '../models/ledger-entry.model.js';
import { PayoutRequestModel, type PayoutRequestMethod } from '../models/payout-request.model.js';
import { SettlementModel } from '../models/settlement.model.js';
import type { DriverDocumentKey } from '../constants/enums.js';
import { DriverProfileModel, type IDriverProfile } from '../models/driver-profile.model.js';
import { UserModel } from '../models/user.model.js';
import { encryptSensitive, maskAadhaar, maskBankAccount, maskPan } from '../utils/crypto.util.js';
import { AppError } from '../utils/response.util.js';
import { notifyAdmins } from './notification.service.js';
import { getPlatformSettings } from './settings.service.js';

function resetDocumentVerification(profile: IDriverProfile, key: DriverDocumentKey): void {
  profile.documentVerifications = {
    ...(profile.documentVerifications ?? {}),
    [key]: { status: 'pending' },
  };
}



export async function getDriverOwnProfile(userId: string) {
  const [user, profile, settings] = await Promise.all([
    UserModel.findById(userId).lean(),
    DriverProfileModel.findOne({ userId }).lean(),
    getPlatformSettings(),
  ]);

  if (!user || !profile) {
    throw new AppError('Driver profile not found', 404, 'NOT_FOUND');
  }

  return {
    user,
    profile,
    platformRates: {
      perKmRatePaise: settings.perKmRatePaise,
      hourlyRatePaise: settings.hourlyRatePaise,
      minimumHours: settings.minimumHours,
      extraHourRatePaise: settings.extraHourRatePaise,
    },
  };
}

export async function updateDriverPricing(
  userId: string,
  input: {
    singleTripChargeRupees: number;
    roundTripChargeRupees: number;
    perKmRateRupees?: number;
    hourlyRateRupees?: number;
  },
) {
  const [profile, settings] = await Promise.all([
    DriverProfileModel.findOne({ userId }),
    getPlatformSettings(),
  ]);
  if (!profile) {
    throw new AppError('Driver profile not found', 404, 'NOT_FOUND');
  }

  if (input.perKmRateRupees !== undefined) {
    const nextPerKmPaise = Math.round(input.perKmRateRupees * 100);
    if (nextPerKmPaise > 0 && settings.perKmRatePaise > 0 && nextPerKmPaise < settings.perKmRatePaise) {
      throw new AppError(
        `Per-KM rate must be at least ₹${(settings.perKmRatePaise / 100).toFixed(0)}/km`,
        400,
        'RATE_BELOW_PLATFORM_MIN',
      );
    }
    profile.perKmRatePaise = nextPerKmPaise;
  }

  if (input.hourlyRateRupees !== undefined) {
    const nextHourlyPaise = Math.round(input.hourlyRateRupees * 100);
    if (nextHourlyPaise > 0 && nextHourlyPaise < settings.hourlyRatePaise) {
      throw new AppError(
        `Hourly rate must be at least ₹${(settings.hourlyRatePaise / 100).toFixed(0)}/hr`,
        400,
        'RATE_BELOW_PLATFORM_MIN',
      );
    }
    profile.hourlyRatePaise = nextHourlyPaise > 0 ? nextHourlyPaise : undefined;
  }

  profile.singleTripChargePaise = Math.round(input.singleTripChargeRupees * 100);
  profile.roundTripChargePaise = Math.round(input.roundTripChargeRupees * 100);
  await profile.save();
  return DriverProfileModel.findById(profile._id).lean();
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
  return DriverProfileModel.findById(profile._id).lean();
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

export async function updateDriverBankDetails(
  userId: string,
  input: {
    upiId?: string;
    accountHolderName: string;
    bankName: string;
    ifscCode: string;
    accountNumber: string;
  },
) {
  const profile = await DriverProfileModel.findOne({ userId });
  if (!profile) {
    throw new AppError('Driver profile not found', 404, 'NOT_FOUND');
  }

  if (input.upiId) {
    profile.upiId = input.upiId.trim();
  }
  profile.bankDetails = {
    accountHolderName: input.accountHolderName.trim(),
    bankName: input.bankName.trim(),
    ifscCode: input.ifscCode.trim().toUpperCase(),
    accountNumberEncrypted: encryptSensitive(input.accountNumber.trim()),
    accountNumberMasked: maskBankAccount(input.accountNumber.trim()),
  };
  await profile.save();
  return DriverProfileModel.findById(profile._id).lean();
}

export async function getDriverPortalLedger(params: {
  driverId: string;
  from?: string;
  to?: string;
}) {
  const filter: Record<string, unknown> = { driverId: params.driverId };
  if (params.from || params.to) {
    const dateFilter: Record<string, Date> = {};
    if (params.from) dateFilter.$gte = new Date(params.from);
    if (params.to) {
      const end = new Date(params.to);
      end.setHours(23, 59, 59, 999);
      dateFilter.$lte = end;
    }
    filter.createdAt = dateFilter;
  }

  const [rawEntries, unsettledRows, settlements, payoutRequests] = await Promise.all([
    LedgerEntryModel.find(filter)
      .populate('bookingId', 'bookingCode tripType status distanceKm')
      .sort({ createdAt: -1, _id: -1 })
      .lean(),
    LedgerEntryModel.find({ driverId: params.driverId, settled: false })
      .select('amountDuePaise')
      .lean(),
    SettlementModel.find({ driverId: params.driverId }).sort({ createdAt: -1 }).lean(),
    PayoutRequestModel.find({ driverId: params.driverId }).sort({ createdAt: -1 }).lean(),
  ]);

  let receivableFromAdminPaise = 0;
  let payableToAdminPaise = 0;
  for (const row of unsettledRows) {
    if (row.amountDuePaise > 0) receivableFromAdminPaise += row.amountDuePaise;
    else if (row.amountDuePaise < 0) payableToAdminPaise += Math.abs(row.amountDuePaise);
  }
  const netDuePaise = receivableFromAdminPaise - payableToAdminPaise;

  // Strip markupPaise completely for driver visibility
  const entries = rawEntries.map((e) => ({
    _id: e._id,
    bookingId: e.bookingId,
    driverId: e.driverId,
    advancePaise: e.advancePaise,
    driverChargePaise: e.driverChargePaise,
    extraChargePaise: e.extraChargePaise,
    amountDuePaise: e.amountDuePaise,
    settled: e.settled,
    settlementId: e.settlementId,
    description: e.description,
    createdAt: e.createdAt,
  }));

  return {
    entries,
    settlements,
    payoutRequests,
    receivableFromAdminPaise,
    payableToAdminPaise,
    netDuePaise,
  };
}

export async function listDriverPayoutRequests(driverId: string) {
  return PayoutRequestModel.find({ driverId }).sort({ createdAt: -1 }).lean();
}

export async function createDriverPayoutRequest(
  driverId: string,
  input: {
    amountRupees: number;
    method: PayoutRequestMethod;
    note?: string;
  },
) {
  const [user, profile, unsettledRows, pendingRequests] = await Promise.all([
    UserModel.findById(driverId).select('name').lean(),
    DriverProfileModel.findOne({ userId: driverId }).select('upiId bankDetails').lean(),
    LedgerEntryModel.find({ driverId, settled: false }).select('amountDuePaise').lean(),
    PayoutRequestModel.find({ driverId, status: 'pending' }).select('amountPaise').lean(),
  ]);

  if (!profile) {
    throw new AppError('Driver profile not found', 404, 'NOT_FOUND');
  }

  const netDuePaise = unsettledRows.reduce((sum, r) => sum + r.amountDuePaise, 0);
  const pendingTotalPaise = pendingRequests.reduce((sum, r) => sum + r.amountPaise, 0);
  const availableToRequestPaise = Math.max(0, netDuePaise - pendingTotalPaise);
  const requestedPaise = Math.round(input.amountRupees * 100);

  if (netDuePaise <= 0 || requestedPaise > availableToRequestPaise) {
    throw new AppError(
      `Maximum available balance to request is ₹${(availableToRequestPaise / 100).toFixed(2)}`,
      400,
      'INSUFFICIENT_PAYOUT_BALANCE',
    );
  }

  let destinationLabel = '';
  if (input.method === 'upi') {
    if (!profile.upiId) {
      throw new AppError('Please save your UPI ID in Profile first', 400, 'UPI_REQUIRED');
    }
    destinationLabel = profile.upiId;
  } else {
    if (!profile.bankDetails?.accountNumberMasked || !profile.bankDetails.ifscCode) {
      throw new AppError('Please save your Bank Account details in Profile first', 400, 'BANK_REQUIRED');
    }
    destinationLabel = `${profile.bankDetails.bankName} • ${profile.bankDetails.accountNumberMasked} (${profile.bankDetails.ifscCode})`;
  }

  const created = await PayoutRequestModel.create({
    driverId,
    amountPaise: requestedPaise,
    method: input.method,
    destinationLabel,
    note: input.note,
    status: 'pending',
  });

  await notifyAdmins({
    title: 'Driver Payout Request',
    message: `${user?.name ?? 'Driver'} requested ₹${(requestedPaise / 100).toFixed(2)} via ${input.method.toUpperCase()} (${destinationLabel}).`,
    type: 'payout_request',
  });

  return created;
}
