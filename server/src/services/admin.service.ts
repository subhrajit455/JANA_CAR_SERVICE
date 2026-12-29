import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { AuditLogModel } from '../models/audit-log.model.js';
import { BookingModel } from '../models/booking.model.js';
import { CarModel } from '../models/car.model.js';
import { CustomerProfileModel } from '../models/customer-profile.model.js';
import { DriverProfileModel } from '../models/driver-profile.model.js';
import { LedgerEntryModel } from '../models/ledger-entry.model.js';
import { PaymentModel } from '../models/payment.model.js';
import { ReviewModel } from '../models/review.model.js';
import { SettlementModel } from '../models/settlement.model.js';
import { UserModel } from '../models/user.model.js';
import { WhatsAppLogModel } from '../models/whatsapp-log.model.js';
import { encryptSensitive, maskAadhaar, maskPan } from '../utils/crypto.util.js';
import { AppError } from '../utils/response.util.js';
import { recordAuditLog } from './audit.service.js';
import { expireUnansweredConfirmedBookings } from './booking.service.js';
import { getDriverNetDuePaise } from './ledger.service.js';
import { notifyUser } from './notification.service.js';

export async function listDriversForAdmin(status?: string) {
  const filter: Record<string, unknown> = {};
  if (status && status !== 'all') filter.status = status;

  const profiles = await DriverProfileModel.find(filter)
    .populate('userId', 'name email phone isBlocked mustChangePassword createdAt')
    .sort({ createdAt: -1 })
    .lean();

  return Promise.all(
    profiles.map(async (p) => {
      const userObj = p.userId as unknown as {
        _id: unknown;
        name: string;
        email: string;
        phone: string;
        isBlocked: boolean;
        mustChangePassword: boolean;
        createdAt: Date;
      };
      const netDuePaise = await getDriverNetDuePaise(String(userObj._id));
      return {
        ...p,
        user: userObj,
        driverId: String(userObj._id),
        netDuePaise,
      };
    }),
  );
}

export async function getDriverDetailsForAdmin(driverId: string) {
  const [user, profile] = await Promise.all([
    UserModel.findOne({ _id: driverId, role: 'driver' }).lean(),
    DriverProfileModel.findOne({ userId: driverId }).lean(),
  ]);

  if (!user || !profile) {
    throw new AppError('Driver not found', 404, 'NOT_FOUND');
  }

  const [bookings, ledgerEntries, settlements, reviews, auditLogs] = await Promise.all([
    BookingModel.find({ driverId })
      .populate('customerId', 'name phone email')
      .populate('carId', 'make modelName registrationNumber')
      .sort({ createdAt: -1 })
      .lean(),
    LedgerEntryModel.find({ driverId })
      .populate('bookingId', 'bookingCode tripType status')
      .sort({ createdAt: -1 })
      .lean(),
    SettlementModel.find({ driverId })
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .lean(),
    ReviewModel.find({ driverId })
      .populate('customerId', 'name')
      .populate('bookingId', 'bookingCode')
      .sort({ createdAt: -1 })
      .lean(),
    AuditLogModel.find({
      $or: [
        { targetId: driverId },
        { targetId: String(profile._id) },
        { 'details.driverId': driverId },
      ],
    })
      .populate('adminId', 'name email')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
  ]);

  const netDuePaise = ledgerEntries
    .filter((l) => !l.settled)
    .reduce((sum, l) => sum + l.amountDuePaise, 0);

  return {
    user,
    profile,
    netDuePaise,
    bookings,
    ledgerEntries,
    settlements,
    reviews,
    auditLogs,
  };
}

export async function updateDriverByAdmin(
  adminId: string,
  driverId: string,
  input: {
    upiId?: string;
    singleTripChargeRupees?: number;
    roundTripChargeRupees?: number;
    licenceExpiry?: string;
  },
) {
  const profile = await DriverProfileModel.findOne({ userId: driverId });
  if (!profile) throw new AppError('Driver not found', 404, 'NOT_FOUND');

  if (input.upiId !== undefined) profile.upiId = input.upiId;
  if (input.singleTripChargeRupees !== undefined) {
    profile.singleTripChargePaise = Math.round(input.singleTripChargeRupees * 100);
  }
  if (input.roundTripChargeRupees !== undefined) {
    profile.roundTripChargePaise = Math.round(input.roundTripChargeRupees * 100);
  }
  if (input.licenceExpiry) {
    profile.licenceExpiry = new Date(input.licenceExpiry);
  }

  await profile.save();

  await recordAuditLog({
    adminId,
    action: 'UPDATE_DRIVER_DETAILS',
    targetType: 'driver_profile',
    targetId: String(profile._id),
    details: { driverId, ...input },
  });

  return profile;
}

export async function approveDriver(adminId: string, driverId: string) {
  const profile = await DriverProfileModel.findOne({ userId: driverId });
  if (!profile) throw new AppError('Driver not found', 404, 'NOT_FOUND');

  profile.status = 'approved';
  profile.rejectionReason = undefined;
  await profile.save();

  await recordAuditLog({
    adminId,
    action: 'APPROVE_DRIVER',
    targetType: 'driver_profile',
    targetId: String(profile._id),
    details: { driverId },
  });

  await notifyUser({
    userId: driverId,
    title: 'Application Approved',
    message: 'Your Jana Car Service driver account has been approved. You can now go online.',
    type: 'new_driver',
  });

  return profile;
}

export async function rejectDriver(adminId: string, driverId: string, reason: string) {
  const profile = await DriverProfileModel.findOne({ userId: driverId });
  if (!profile) throw new AppError('Driver not found', 404, 'NOT_FOUND');

  profile.status = 'rejected';
  profile.isOnline = false;
  profile.rejectionReason = reason;
  await profile.save();

  await recordAuditLog({
    adminId,
    action: 'REJECT_DRIVER',
    targetType: 'driver_profile',
    targetId: String(profile._id),
    details: { driverId, reason },
  });

  await notifyUser({
    userId: driverId,
    title: 'Application Rejected',
    message: `Your driver application was rejected. Reason: ${reason}`,
    type: 'driver_rejected',
  });

  return profile;
}

export async function setDriverActiveStatus(adminId: string, driverId: string, active: boolean) {
  const profile = await DriverProfileModel.findOne({ userId: driverId });
  if (!profile) throw new AppError('Driver not found', 404, 'NOT_FOUND');

  profile.status = active ? 'approved' : 'deactivated';
  if (!active) profile.isOnline = false;
  await profile.save();

  await recordAuditLog({
    adminId,
    action: active ? 'ACTIVATE_DRIVER' : 'DEACTIVATE_DRIVER',
    targetType: 'driver_profile',
    targetId: String(profile._id),
    details: { driverId },
  });

  return profile;
}

export async function createDriverByAdmin(
  adminId: string,
  input: {
    name: string;
    email: string;
    phone: string;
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
  },
) {
  const existing = await UserModel.findOne({
    $or: [{ email: input.email.toLowerCase() }, { phone: input.phone }],
  }).lean();
  if (existing) {
    throw new AppError('Email or phone already registered', 409, 'DUPLICATE_USER');
  }

  const temporaryPassword = `Jcs@${crypto.randomBytes(4).toString('hex')}`;
  const passwordHash = await bcrypt.hash(temporaryPassword, 10);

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
          mustChangePassword: true,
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
          photoPath: 'default-avatar.png',
          aadhaarEncrypted: encryptSensitive(input.aadhaarNumber),
          aadhaarMasked: maskAadhaar(input.aadhaarNumber),
          panEncrypted: encryptSensitive(input.panNumber),
          panMasked: maskPan(input.panNumber),
          licenceNumber: input.licenceNumber.toUpperCase(),
          licenceExpiry: new Date(input.licenceExpiry),
          documents: {
            aadhaarDocPath: 'seed-aadhaar.png',
            panDocPath: 'seed-pan.png',
            licenceDocPath: 'seed-licence.png',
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
          status: 'approved',
          isOnline: false,
        },
      ],
      { session },
    );

    await recordAuditLog({
      adminId,
      action: 'CREATE_DRIVER',
      targetType: 'user',
      targetId: createdUserId,
      details: { email: input.email, phone: input.phone },
      session,
    });

    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  return {
    driverId: createdUserId,
    temporaryPassword,
  };
}

export async function listCustomersForAdmin(search?: string) {
  const filter: Record<string, unknown> = { role: 'customer' };
  if (search?.trim()) {
    const regex = new RegExp(search.trim(), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  return UserModel.find(filter).sort({ createdAt: -1 }).lean();
}

export async function getCustomerDetailsForAdmin(customerId: string) {
  const [user, profile, cars, bookings, payments] = await Promise.all([
    UserModel.findOne({ _id: customerId, role: 'customer' }).lean(),
    CustomerProfileModel.findOne({ userId: customerId }).lean(),
    CarModel.find({ customerId }).lean(),
    BookingModel.find({ customerId })
      .populate('driverId', 'name phone')
      .populate('carId', 'make modelName registrationNumber')
      .sort({ createdAt: -1 })
      .lean(),
    PaymentModel.find({ customerId }).sort({ createdAt: -1 }).lean(),
  ]);

  if (!user) throw new AppError('Customer not found', 404, 'NOT_FOUND');
  return { user, profile, cars, bookings, payments };
}

export async function setCustomerBlockStatus(adminId: string, customerId: string, block: boolean) {
  const user = await UserModel.findOne({ _id: customerId, role: 'customer' });
  if (!user) throw new AppError('Customer not found', 404, 'NOT_FOUND');

  user.isBlocked = block;
  await user.save();

  await recordAuditLog({
    adminId,
    action: block ? 'BLOCK_CUSTOMER' : 'UNBLOCK_CUSTOMER',
    targetType: 'user',
    targetId: customerId,
  });

  return user;
}

export async function listBookingsForAdmin(filters: {
  status?: string;
  driverId?: string;
  customerId?: string;
  from?: string;
  to?: string;
}) {
  await expireUnansweredConfirmedBookings();

  const query: Record<string, unknown> = {};
  if (filters.status && filters.status !== 'all') query.status = filters.status;
  if (filters.driverId) query.driverId = filters.driverId;
  if (filters.customerId) query.customerId = filters.customerId;
  if (filters.from || filters.to) {
    const dateRange: Record<string, Date> = {};
    if (filters.from) dateRange.$gte = new Date(filters.from);
    if (filters.to) {
      const end = new Date(filters.to);
      end.setHours(23, 59, 59, 999);
      dateRange.$lte = end;
    }
    query.startTime = dateRange;
  }

  return BookingModel.find(query)
    .populate('customerId', 'name phone email')
    .populate('driverId', 'name phone email')
    .populate('carId', 'make modelName registrationNumber')
    .sort({ createdAt: -1 })
    .lean();
}

export async function listPaymentsForAdmin(status?: string) {
  const filter: Record<string, unknown> = {};
  if (status && status !== 'all') filter.status = status;

  return PaymentModel.find(filter)
    .populate('bookingId', 'bookingCode status tripType pickupAddress dropAddress startTime totalPaise advancePaise balancePaise')
    .populate('customerId', 'name phone email')
    .populate('verifiedBy', 'name')
    .populate('refundMarkedBy', 'name')
    .sort({ createdAt: -1 })
    .lean();
}

export async function listSettlementsForAdmin() {
  return SettlementModel.find()
    .populate('driverId', 'name phone email')
    .populate('createdBy', 'name')
    .populate({
      path: 'ledgerIds',
      select: 'bookingId amountDuePaise driverChargePaise advancePaise markupPaise description',
      populate: { path: 'bookingId', select: 'bookingCode tripType' },
    })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
}

export async function broadcastNotice(params: {
  adminId: string;
  audience: 'all' | 'customer' | 'driver';
  title: string;
  message: string;
}) {
  const filter: Record<string, unknown> = { isBlocked: false };
  if (params.audience === 'customer') filter.role = 'customer';
  else if (params.audience === 'driver') filter.role = 'driver';
  else filter.role = { $in: ['customer', 'driver'] };

  const users = await UserModel.find(filter).select('_id').lean();
  await Promise.all(
    users.map((u) =>
      notifyUser({
        userId: String(u._id),
        title: params.title,
        message: params.message,
        type: 'broadcast',
      }),
    ),
  );

  await recordAuditLog({
    adminId: params.adminId,
    action: 'BROADCAST_NOTICE',
    targetType: 'notification',
    targetId: params.audience,
    details: { title: params.title, recipientCount: users.length },
  });

  return { sentCount: users.length };
}

export async function getDashboardStats() {
  await expireUnansweredConfirmedBookings();

  const [
    totalBookings,
    pendingApprovals,
    failedPayments,
    activeDrivers,
    totalCustomers,
    statusCounts,
    completedBookings,
    paidAdvances,
    refundedPayments,
    unsettledLedgers,
    allDrivers,
  ] = await Promise.all([
    BookingModel.countDocuments(),
    DriverProfileModel.countDocuments({ status: 'pending' }),
    PaymentModel.countDocuments({ status: 'failed' }),
    DriverProfileModel.countDocuments({ status: 'approved' }),
    UserModel.countDocuments({ role: 'customer' }),
    BookingModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    BookingModel.find({ status: { $in: ['PAID', 'SETTLED'] } })
      .select('totalPaise extraChargePaise markupPaise actualEndTime createdAt')
      .lean(),
    PaymentModel.aggregate<{ total: number }>([
      { $match: { status: 'paid', type: { $in: ['advance', 'balance'] } } },
      { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]),
    PaymentModel.aggregate<{ total: number }>([
      { $match: { status: 'refunded', type: 'refund' } },
      { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]),
    LedgerEntryModel.find({ settled: false }).select('amountDuePaise').lean(),
    DriverProfileModel.find().select('userId').lean(),
  ]);

  const netSettlementDuePaise = unsettledLedgers.reduce((sum, l) => sum + l.amountDuePaise, 0);
  const grossCollectionPaise = Math.max(
    0,
    (paidAdvances[0]?.total ?? 0) - (refundedPayments[0]?.total ?? 0),
  );
  const platformMarkupPaise = completedBookings.reduce((sum, b) => sum + b.markupPaise, 0);

  const dailyMap = new Map<string, { date: string; grossPaise: number; markupPaise: number }>();
  const monthlyMap = new Map<string, { month: string; grossPaise: number; markupPaise: number }>();

  for (const b of completedBookings) {
    const dt = new Date(b.actualEndTime ?? b.createdAt);
    const dayKey = dt.toISOString().slice(0, 10);
    const monthKey = dt.toISOString().slice(0, 7);
    const gross = b.totalPaise + b.extraChargePaise;

    const dEntry = dailyMap.get(dayKey) ?? { date: dayKey, grossPaise: 0, markupPaise: 0 };
    dEntry.grossPaise += gross;
    dEntry.markupPaise += b.markupPaise;
    dailyMap.set(dayKey, dEntry);

    const mEntry = monthlyMap.get(monthKey) ?? { month: monthKey, grossPaise: 0, markupPaise: 0 };
    mEntry.grossPaise += gross;
    mEntry.markupPaise += b.markupPaise;
    monthlyMap.set(monthKey, mEntry);
  }

  return {
    totalBookings,
    pendingApprovals,
    failedPayments,
    grossCollectionPaise,
    platformMarkupPaise,
    netSettlementDuePaise,
    activeDrivers,
    totalDrivers: allDrivers.length,
    totalCustomers,
    bookingsByStatus: statusCounts.map((s) => ({ status: s._id, count: s.count })),
    dailyRevenue: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-14),
    monthlyRevenue: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)).slice(-6),
  };
}

export async function listAuditLogs() {
  return AuditLogModel.find()
    .populate('adminId', 'name email')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
}

export async function listWhatsAppLogs() {
  return WhatsAppLogModel.find()
    .populate('userId', 'name role')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
}
