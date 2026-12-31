import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  BOOKING_BUFFER_MINUTES,
  MAX_OTP_ATTEMPTS,
  ROUND_TRIP_WINDOW_HOURS,
  SINGLE_TRIP_WINDOW_HOURS,
  type BookingStatus,
  type TripType,
} from '../constants/enums.js';
import { BookingModel, type IBooking } from '../models/booking.model.js';
import { CarModel } from '../models/car.model.js';
import { DriverProfileModel } from '../models/driver-profile.model.js';
import { PaymentModel } from '../models/payment.model.js';
import { ReviewModel } from '../models/review.model.js';
import { UserModel } from '../models/user.model.js';
import { calculateTripEndCharges, calculateTripPricing } from '../utils/fare.util.js';
import { AppError } from '../utils/response.util.js';
import { queueDriverAndBookingLocation } from './driver-location-buffer.service.js';
import { createBookingLedgerEntry } from './ledger.service.js';
import { resolveRouteDistanceKm } from './map.service.js';
import { notifyAdmins, notifyUser } from './notification.service.js';
import { sendCashCollectionOtp, verifyCashCollectionOtp } from './otp.service.js';
import { refundAdvancePayment } from './payment.service.js';
import { getPlatformSettings } from './settings.service.js';
import { hasAcceptedCurrentTerms } from './terms.service.js';

const VALID_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['ACCEPTED', 'REJECTED', 'REFUNDED', 'CANCELLED'],
  ACCEPTED: ['STARTED', 'CANCELLED', 'REFUNDED'],
  STARTED: ['ENDED'],
  ENDED: ['PAID'],
  PAID: ['SETTLED'],
  SETTLED: [],
  CANCELLED: ['REFUNDED'],
  REJECTED: ['REFUNDED'],
  REFUNDED: [],
};

export function assertValidTransition(from: BookingStatus, to: BookingStatus): void {
  if (!VALID_TRANSITIONS[from]?.includes(to)) {
    throw new AppError(
      `Invalid booking status transition from ${from} to ${to}`,
      400,
      'INVALID_STATUS_TRANSITION',
    );
  }
}

export async function expireUnansweredConfirmedBookings(filter: Record<string, unknown> = {}) {
  const now = new Date();
  const expiredBookings = await BookingModel.find({
    ...filter,
    status: 'CONFIRMED',
    responseDeadlineAt: { $lte: now },
  });

  for (const booking of expiredBookings) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      const paidAdvance = await PaymentModel.findOne({
        bookingId: booking._id,
        type: 'advance',
        status: 'paid',
      }).session(session);

      if (paidAdvance && paidAdvance.amountPaise > 0) {
        await refundAdvancePayment({
          booking,
          amountPaise: paidAdvance.amountPaise,
          reason: 'Driver did not respond within response window',
          session,
        });
        booking.status = 'REFUNDED';
        booking.refundAmountPaise = paidAdvance.amountPaise;
      } else {
        booking.status = 'CANCELLED';
      }
      booking.cancelledBy = 'system';
      booking.cancellationReason = 'Driver did not respond in time';
      await booking.save({ session });
      await session.commitTransaction();

      await notifyUser({
        userId: String(booking.customerId),
        title: 'Booking Expired & Refunded',
        message: `Driver did not accept ${booking.bookingCode} in time. Your advance of ₹${(booking.refundAmountPaise / 100).toFixed(2)} has been refunded.`,
        type: 'refund',
        bookingId: String(booking._id),
      });
    } catch {
      await session.abortTransaction();
    } finally {
      session.endSession();
    }
  }
}

export async function hasDriverBookingOverlap(params: {
  driverId: string;
  startTime: Date;
  expectedEndTime: Date;
  excludeBookingId?: string;
}): Promise<boolean> {
  const bufferMs = BOOKING_BUFFER_MINUTES * 60 * 1000;
  const windowStart = new Date(params.startTime.getTime() - bufferMs);
  const windowEnd = new Date(params.expectedEndTime.getTime() + bufferMs);

  const query: Record<string, unknown> = {
    driverId: params.driverId,
    status: { $in: ['CONFIRMED', 'ACCEPTED', 'STARTED', 'ENDED'] },
    startTime: { $lt: windowEnd },
    expectedEndTime: { $gt: windowStart },
  };
  if (params.excludeBookingId) {
    query._id = { $ne: params.excludeBookingId };
  }

  const existing = await BookingModel.findOne(query).lean();
  return Boolean(existing);
}

function generateBookingCode(): string {
  const rand = crypto.randomInt(100000, 999999);
  return `JCS-${rand}`;
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export async function createBooking(params: {
  customerId: string;
  driverId: string;
  carId: string;
  tripType: TripType;
  pickupAddress: string;
  lat: number;
  lng: number;
  dropAddress: string;
  dropLat: number;
  dropLng: number;
  startTime: string;
  expectedHours: number;
}) {
  await expireUnansweredConfirmedBookings({ driverId: params.driverId });

  const acceptedTerms = await hasAcceptedCurrentTerms(params.customerId, 'customer');
  if (!acceptedTerms) {
    throw new AppError(
      'Please accept the latest Customer Terms & Conditions before booking',
      403,
      'TERMS_ACCEPTANCE_REQUIRED',
    );
  }

  const [car, driverUser, driverProfile, settings] = await Promise.all([
    CarModel.findOne({ _id: params.carId, customerId: params.customerId }).lean(),
    UserModel.findOne({ _id: params.driverId, role: 'driver', isBlocked: false }).lean(),
    DriverProfileModel.findOne({ userId: params.driverId }).lean(),
    getPlatformSettings(),
  ]);

  if (!car) throw new AppError('Car not found for customer', 404, 'CAR_NOT_FOUND');
  if (!driverUser || !driverProfile) {
    throw new AppError('Driver not found', 404, 'DRIVER_NOT_FOUND');
  }
  if (driverProfile.status !== 'approved' || !driverProfile.isOnline) {
    throw new AppError('Driver is not currently available', 400, 'DRIVER_UNAVAILABLE');
  }
  if (new Date(driverProfile.licenceExpiry).getTime() <= Date.now()) {
    throw new AppError('Driver licence has expired', 400, 'DRIVER_LICENCE_EXPIRED');
  }

  const start = new Date(params.startTime);
  if (Number.isNaN(start.getTime())) {
    throw new AppError('Invalid start time', 400, 'INVALID_DATE');
  }
  if (start.getTime() < Date.now() - 60 * 1000) {
    throw new AppError('Pickup date and time must be in the future', 400, 'PAST_START_TIME');
  }

  const routeDistanceKm = await resolveRouteDistanceKm(
    { lat: params.lat, lng: params.lng },
    { lat: params.dropLat, lng: params.dropLng },
  );

  const effectivePerKmPaise =
    driverProfile.perKmRatePaise && driverProfile.perKmRatePaise > 0
      ? Math.max(driverProfile.perKmRatePaise, settings.perKmRatePaise)
      : settings.perKmRatePaise;

  const pricing = calculateTripPricing({
    tripType: params.tripType,
    singleTripChargePaise: driverProfile.singleTripChargePaise,
    roundTripChargePaise: driverProfile.roundTripChargePaise,
    hourlyRatePaise: settings.hourlyRatePaise,
    driverHourlyRatePaise: driverProfile.hourlyRatePaise,
    minimumHours: settings.minimumHours,
    hours: params.expectedHours,
    distanceKm: routeDistanceKm,
    perKmRatePaise: effectivePerKmPaise,
    markupType: settings.markupType,
    markupValue: settings.markupValue,
    advancePercent: settings.advancePercent,
  });

  const windowHours =
    params.tripType === 'single'
      ? SINGLE_TRIP_WINDOW_HOURS
      : params.tripType === 'round'
        ? ROUND_TRIP_WINDOW_HOURS
        : pricing.billedHours;
  const expectedEnd = new Date(start.getTime() + windowHours * 60 * 60 * 1000);

  const [overlap, activeTripNow] = await Promise.all([
    hasDriverBookingOverlap({
      driverId: params.driverId,
      startTime: start,
      expectedEndTime: expectedEnd,
    }),
    BookingModel.findOne({
      driverId: params.driverId,
      status: { $in: ['STARTED', 'ENDED'] },
    })
      .select('_id')
      .lean(),
  ]);

  if (overlap || activeTripNow) {
    throw new AppError(
      'Driver already has an active or overlapping booking (30-minute buffer required)',
      409,
      'BOOKING_OVERLAP',
    );
  }

  const existingPending = await BookingModel.findOne({
    customerId: params.customerId,
    driverId: params.driverId,
    carId: params.carId,
    tripType: params.tripType,
    startTime: start,
    status: 'PENDING_PAYMENT',
  });

  if (existingPending) {
    const advanceChanged = existingPending.advancePaise !== pricing.advancePaise;
    existingPending.pickupAddress = params.pickupAddress;
    existingPending.pickupLocation = { type: 'Point', coordinates: [params.lng, params.lat] };
    existingPending.dropAddress = params.dropAddress;
    existingPending.dropLocation = { type: 'Point', coordinates: [params.dropLng, params.dropLat] };
    existingPending.expectedHours = windowHours;
    existingPending.expectedEndTime = expectedEnd;
    existingPending.bookedHours = pricing.billedHours;
    existingPending.distanceKm = routeDistanceKm;
    existingPending.perKmRatePaise = pricing.perKmRatePaise;
    existingPending.driverChargePaise = pricing.driverChargePaise;
    existingPending.markupPaise = pricing.markupPaise;
    existingPending.totalPaise = pricing.totalPaise;
    existingPending.advancePercent = pricing.advancePercent;
    existingPending.advancePaise = pricing.advancePaise;
    existingPending.extraHourRatePaise = settings.extraHourRatePaise;
    existingPending.balancePaise = pricing.balancePaise;
    existingPending.amountDuePaise = pricing.amountDuePaise;
    if (advanceChanged) {
      existingPending.razorpayOrderId = undefined;
    }
    await existingPending.save();
    return existingPending;
  }

  return BookingModel.create({
    bookingCode: generateBookingCode(),
    customerId: params.customerId,
    driverId: params.driverId,
    carId: params.carId,
    tripType: params.tripType,
    pickupAddress: params.pickupAddress,
    pickupLocation: { type: 'Point', coordinates: [params.lng, params.lat] },
    dropAddress: params.dropAddress,
    dropLocation: { type: 'Point', coordinates: [params.dropLng, params.dropLat] },
    startTime: start,
    expectedHours: windowHours,
    expectedEndTime: expectedEnd,
    bookedHours: pricing.billedHours,
    distanceKm: routeDistanceKm,
    perKmRatePaise: pricing.perKmRatePaise,
    driverChargePaise: pricing.driverChargePaise,
    markupPaise: pricing.markupPaise,
    totalPaise: pricing.totalPaise,
    advancePercent: pricing.advancePercent,
    advancePaise: pricing.advancePaise,
    extraHourRatePaise: settings.extraHourRatePaise,
    balancePaise: pricing.balancePaise,
    amountDuePaise: pricing.amountDuePaise,
    status: 'PENDING_PAYMENT',
  });
}

export async function driverAcceptBooking(driverId: string, bookingId: string) {
  await expireUnansweredConfirmedBookings({ _id: bookingId });

  const booking = await BookingModel.findOne({ _id: bookingId, driverId });
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

  assertValidTransition(booking.status, 'ACCEPTED');

  const overlap = await hasDriverBookingOverlap({
    driverId,
    startTime: booking.startTime,
    expectedEndTime: booking.expectedEndTime,
    excludeBookingId: String(booking._id),
  });
  if (overlap) {
    throw new AppError('Overlapping booking exists', 409, 'BOOKING_OVERLAP');
  }

  booking.status = 'ACCEPTED';
  await booking.save();

  await notifyUser({
    userId: String(booking.customerId),
    title: 'Driver Accepted Booking',
    message: `Driver accepted booking ${booking.bookingCode}. Your Start OTP is ready.`,
    type: 'booking_accepted',
    bookingId: String(booking._id),
  });

  return booking;
}

export async function driverRejectBooking(driverId: string, bookingId: string, reason: string) {
  await expireUnansweredConfirmedBookings({ _id: bookingId });

  const booking = await BookingModel.findOne({ _id: bookingId, driverId });
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

  assertValidTransition(booking.status, 'REJECTED');

  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    booking.rejectionReason = reason;

    const paidAdvance = await PaymentModel.findOne({
      bookingId: booking._id,
      type: 'advance',
      status: 'paid',
    }).session(session);

    if (paidAdvance && paidAdvance.amountPaise > 0) {
      await refundAdvancePayment({
        booking,
        amountPaise: paidAdvance.amountPaise,
        reason: `Driver rejected: ${reason}`,
        session,
      });
      booking.status = 'REFUNDED';
      booking.refundAmountPaise = paidAdvance.amountPaise;
    } else {
      booking.status = 'REJECTED';
    }

    await booking.save({ session });
    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  await notifyUser({
    userId: String(booking.customerId),
    title: 'Booking Declined & Advance Refunded',
    message: `Booking ${booking.bookingCode} was declined (${reason}). Advance ₹${(booking.refundAmountPaise / 100).toFixed(2)} has been refunded.`,
    type: 'refund',
    bookingId: String(booking._id),
  });

  return booking;
}

export async function driverArriving(driverId: string, bookingId: string) {
  const booking = await BookingModel.findOne({ _id: bookingId, driverId });
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  if (booking.status !== 'ACCEPTED') {
    throw new AppError('Driver arriving alert applies only to accepted bookings', 400, 'INVALID_BOOKING_STATUS');
  }

  await notifyUser({
    userId: String(booking.customerId),
    title: 'Driver is Arriving',
    message: `Your driver is on the way to pickup for booking ${booking.bookingCode}.`,
    type: 'driver_arriving',
    bookingId: String(booking._id),
  });

  return { notified: true };
}

export async function updateBookingLiveLocation(
  driverId: string,
  bookingId: string,
  lat: number,
  lng: number,
) {
  const booking = await BookingModel.findOne({ _id: bookingId, driverId })
    .select('_id status')
    .lean();
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  if (!['ACCEPTED', 'STARTED'].includes(booking.status)) {
    throw new AppError(
      'Live location updates are active only during ACCEPTED or STARTED trips',
      400,
      'INVALID_BOOKING_STATUS',
    );
  }

  return queueDriverAndBookingLocation({ driverId, bookingId, lat, lng });
}

export async function driverStartTrip(driverId: string, bookingId: string, otp: string) {
  const booking = await BookingModel.findOne({ _id: bookingId, driverId }).select('+otpCode');
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

  assertValidTransition(booking.status, 'STARTED');

  if (booking.otpExpiresAt && new Date() > booking.otpExpiresAt) {
    throw new AppError('Trip OTP has expired', 400, 'OTP_EXPIRED');
  }

  if (booking.otpAttempts >= MAX_OTP_ATTEMPTS) {
    throw new AppError('Maximum OTP attempts exceeded', 429, 'OTP_MAX_ATTEMPTS');
  }

  if (booking.otpCode !== otp) {
    booking.otpAttempts += 1;
    await booking.save();
    throw new AppError(
      `Invalid OTP (${MAX_OTP_ATTEMPTS - booking.otpAttempts} attempts remaining)`,
      400,
      'INVALID_OTP',
    );
  }

  booking.status = 'STARTED';
  booking.actualStartTime = new Date();
  await booking.save();

  await notifyUser({
    userId: String(booking.customerId),
    title: 'Trip Started',
    message: `Your trip for booking ${booking.bookingCode} has started.`,
    type: 'trip_started',
    bookingId: String(booking._id),
  });

  return booking;
}

export async function driverEndTrip(driverId: string, bookingId: string) {
  const booking = await BookingModel.findOne({ _id: bookingId, driverId });
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

  assertValidTransition(booking.status, 'ENDED');

  const actualEndTime = new Date();
  const actualStart = booking.actualStartTime ?? booking.startTime;
  const elapsedHours = Math.max(
    0.1,
    (actualEndTime.getTime() - actualStart.getTime()) / (1000 * 60 * 60),
  );

  const endCharges = calculateTripEndCharges({
    tripType: booking.tripType,
    bookedHours: booking.bookedHours,
    actualHours: elapsedHours,
    extraHourRatePaise: booking.extraHourRatePaise,
    totalPaise: booking.totalPaise,
    advancePaise: booking.advancePaise,
  });

  booking.actualEndTime = actualEndTime;
  booking.extraHours = endCharges.extraHours;
  booking.extraChargePaise = endCharges.extraChargePaise;
  booking.balancePaise = endCharges.balancePaise;
  booking.status = 'ENDED';
  await booking.save();

  await notifyUser({
    userId: String(booking.customerId),
    title: 'Trip Ended — Balance Due',
    message: `Trip ${booking.bookingCode} ended. Balance due to driver: ₹${(endCharges.balancePaise / 100).toFixed(2)} (via UPI QR or Cash).`,
    type: 'trip_ended_balance',
    bookingId: String(booking._id),
  });

  return booking;
}

export async function initiateCashCollection(driverId: string, bookingId: string) {
  const booking = await BookingModel.findOne({ _id: bookingId, driverId }).lean();
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  if (booking.status !== 'ENDED') {
    throw new AppError('Cash collection can only start after trip has ENDED', 400, 'INVALID_BOOKING_STATUS');
  }

  const customer = await UserModel.findById(booking.customerId).select('phone').lean();
  if (!customer?.phone) {
    throw new AppError('Customer phone not found', 404, 'CUSTOMER_NOT_FOUND');
  }

  return sendCashCollectionOtp({
    bookingId: String(booking._id),
    bookingCode: booking.bookingCode,
    customerId: String(booking.customerId),
    phone: customer.phone,
    amountPaise: booking.balancePaise,
  });
}

export async function confirmCashCollection(driverId: string, bookingId: string, otp: string) {
  const booking = await BookingModel.findOne({ _id: bookingId, driverId }).lean();
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  if (booking.status !== 'ENDED') {
    throw new AppError('Booking must be in ENDED status', 400, 'INVALID_BOOKING_STATUS');
  }

  const customer = await UserModel.findById(booking.customerId).select('phone').lean();
  if (!customer?.phone) {
    throw new AppError('Customer phone not found', 404, 'CUSTOMER_NOT_FOUND');
  }

  await verifyCashCollectionOtp({
    bookingId: String(booking._id),
    phone: customer.phone,
    otp,
  });

  return confirmBalancePaid({ bookingId, driverId, mode: 'cash' });
}

export async function confirmBalancePaid(params: {
  bookingId: string;
  driverId: string;
  mode: 'qr' | 'cash';
}) {
  const session = await mongoose.startSession();
  let booking: IBooking;

  try {
    session.startTransaction();
    const found = await BookingModel.findOne({
      _id: params.bookingId,
      driverId: params.driverId,
    }).session(session);

    if (!found) throw new AppError('Booking not found', 404, 'NOT_FOUND');
    assertValidTransition(found.status, 'PAID');

    found.status = 'PAID';
    found.balanceMode = params.mode;
    await found.save({ session });
    booking = found;

    await PaymentModel.create(
      [
        {
          bookingId: found._id,
          customerId: found.customerId,
          type: 'balance',
          mode: params.mode === 'qr' ? 'upi_qr' : 'cash',
          amountPaise: found.balancePaise,
          transactionRef: `BAL-${found.bookingCode}`,
          status: 'paid',
          verifiedAt: new Date(),
        },
      ],
      { session },
    );

    await createBookingLedgerEntry({
      bookingId: String(found._id),
      driverId: String(found.driverId),
      advancePaise: found.advancePaise,
      markupPaise: found.markupPaise,
      driverChargePaise: found.driverChargePaise,
      extraChargePaise: found.extraChargePaise,
      amountDuePaise: found.amountDuePaise,
      description: `${found.tripType.toUpperCase()} trip ${found.bookingCode}`,
      createdBy: params.driverId,
      session,
    });

    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  await Promise.all([
    notifyUser({
      userId: String(booking.customerId),
      title: 'Balance Payment Received',
      message: `Driver confirmed receipt of ₹${(booking.balancePaise / 100).toFixed(2)} for ${booking.bookingCode}.`,
      type: 'payment_received',
      bookingId: String(booking._id),
    }),
    notifyUser({
      userId: String(booking.driverId),
      title: 'Trip Payment Recorded',
      message: `Balance ₹${(booking.balancePaise / 100).toFixed(2)} (${params.mode.toUpperCase()}) recorded for ${booking.bookingCode}.`,
      type: 'payment_received',
      bookingId: String(booking._id),
      sendWhatsApp: false,
    }),
  ]);

  return booking;
}

export async function cancelBooking(params: {
  bookingId: string;
  actorId: string;
  actorRole: 'customer' | 'admin';
  reason: string;
}) {
  const booking = await BookingModel.findById(params.bookingId);
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

  if (params.actorRole === 'customer') {
    if (String(booking.customerId) !== params.actorId) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    if (booking.status !== 'PENDING_PAYMENT') {
      throw new AppError(
        'Confirmed bookings cannot be cancelled directly. Please contact Admin for cancellation assistance.',
        403,
        'ADMIN_CANCELLATION_REQUIRED',
      );
    }
  }

  assertValidTransition(booking.status, 'CANCELLED');

  const settings = await getPlatformSettings();
  const hoursUntilPickup = (booking.startTime.getTime() - Date.now()) / (1000 * 60 * 60);
  const eligibleForFullRefund =
    params.actorRole === 'admin' || hoursUntilPickup >= settings.freeCancelHoursBeforePickup;

  const session = await mongoose.startSession();
  try {
    session.startTransaction();

    const paidAdvance = await PaymentModel.findOne({
      bookingId: booking._id,
      type: 'advance',
      status: 'paid',
    }).session(session);

    const refundAmount = paidAdvance && eligibleForFullRefund ? paidAdvance.amountPaise : 0;

    if (refundAmount > 0) {
      await refundAdvancePayment({
        booking,
        amountPaise: refundAmount,
        reason: params.reason,
        actorId: params.actorId,
        session,
      });
      booking.status = 'REFUNDED';
    } else {
      booking.status = 'CANCELLED';
    }

    booking.refundAmountPaise = refundAmount;
    booking.cancellationReason = params.reason;
    booking.cancelledBy = params.actorRole;
    await booking.save({ session });

    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  await Promise.all([
    notifyUser({
      userId: String(booking.driverId),
      title: 'Booking Cancelled',
      message: `Booking ${booking.bookingCode} was cancelled. Reason: ${params.reason}`,
      type: 'cancellation',
      bookingId: String(booking._id),
    }),
    notifyUser({
      userId: String(booking.customerId),
      title: booking.refundAmountPaise > 0 ? 'Booking Cancelled & Refunded' : 'Booking Cancelled',
      message: `Booking ${booking.bookingCode} cancelled. Refund: ₹${(booking.refundAmountPaise / 100).toFixed(2)}.`,
      type: booking.refundAmountPaise > 0 ? 'refund' : 'cancellation',
      bookingId: String(booking._id),
    }),
  ]);

  return booking;
}

export async function requestBookingCancellation(params: {
  bookingId: string;
  customerId: string;
  reason: string;
}) {
  const booking = await BookingModel.findOne({
    _id: params.bookingId,
    customerId: params.customerId,
  }).lean();
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

  if (!['CONFIRMED', 'ACCEPTED'].includes(booking.status)) {
    throw new AppError(
      'Cancellation requests can only be submitted before the trip starts',
      400,
      'INVALID_BOOKING_STATUS',
    );
  }

  await notifyAdmins({
    title: 'Customer Cancellation Request',
    message: `Customer requested cancellation for ${booking.bookingCode}. Reason: ${params.reason}`,
    type: 'cancellation_request',
    bookingId: String(booking._id),
  });

  return { requested: true, bookingCode: booking.bookingCode };
}

const POST_TRIP_CONTACT_WINDOW_MS = 30 * 60 * 1000;

function canExposeDriverContact(booking: {
  status: string;
  actualEndTime?: Date | string | null;
  expectedEndTime?: Date | string | null;
  updatedAt?: Date | string | null;
}): boolean {
  if (['CONFIRMED', 'ACCEPTED', 'STARTED'].includes(booking.status)) {
    return true;
  }
  if (['ENDED', 'PAID', 'SETTLED'].includes(booking.status)) {
    const completedAt = booking.actualEndTime ?? booking.updatedAt ?? booking.expectedEndTime;
    if (!completedAt) return false;
    return Date.now() - new Date(completedAt).getTime() <= POST_TRIP_CONTACT_WINDOW_MS;
  }
  return false;
}

function buildCustomerDriverSummary(params: {
  booking: {
    status: string;
    actualEndTime?: Date | string | null;
    expectedEndTime?: Date | string | null;
    updatedAt?: Date | string | null;
    liveLocation?: { type: 'Point'; coordinates: [number, number] };
  };
  driverUser: { _id: unknown; name: string; phone?: string };
  driverProfile: {
    photoPath?: string;
    ratingAvg?: number;
    ratingCount?: number;
    licenceExpiry?: Date;
    upiId?: string;
    location?: { type: 'Point'; coordinates: [number, number] };
  } | null;
}) {
  const { booking, driverUser, driverProfile } = params;
  const isConfirmedOrLater = [
    'CONFIRMED',
    'ACCEPTED',
    'STARTED',
    'ENDED',
    'PAID',
    'SETTLED',
  ].includes(booking.status);
  const exposeContact = canExposeDriverContact(booking);

  return {
    _id: driverUser._id,
    name: driverUser.name,
    photoPath: driverProfile?.photoPath,
    ratingAvg: driverProfile?.ratingAvg ?? 0,
    ratingCount: driverProfile?.ratingCount ?? 0,
    licenceVerified: true,
    ...(isConfirmedOrLater
      ? {
          ...(exposeContact ? { phone: driverUser.phone } : {}),
          licenceExpiry: driverProfile?.licenceExpiry,
          ...(booking.status === 'ENDED' ? { upiId: driverProfile?.upiId } : {}),
          ...(exposeContact
            ? { liveLocation: booking.liveLocation ?? driverProfile?.location }
            : {}),
        }
      : {}),
  };
}

export async function getBookingByIdForUser(params: {
  bookingId: string;
  userId: string;
  role: 'customer' | 'driver' | 'admin';
}) {
  await expireUnansweredConfirmedBookings({ _id: params.bookingId });

  const booking = await BookingModel.findById(params.bookingId)
    .select('+otpCode')
    .populate('carId', 'make modelName registrationNumber fuel transmission photoPath')
    .populate('driverId', 'name phone')
    .populate('customerId', 'name phone')
    .lean();

  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

  const custObj = booking.customerId as unknown as { _id: unknown; name: string; phone?: string };
  const drvObj = booking.driverId as unknown as { _id: unknown; name: string; phone?: string };

  if (params.role === 'customer' && String(custObj._id) !== params.userId) {
    throw new AppError('Forbidden', 403, 'FORBIDDEN');
  }
  if (params.role === 'driver' && String(drvObj._id) !== params.userId) {
    throw new AppError('Forbidden', 403, 'FORBIDDEN');
  }

  const [driverProfile, payments, review] = await Promise.all([
    DriverProfileModel.findOne({ userId: drvObj._id })
      .select('userId photoPath licenceNumber licenceExpiry ratingAvg ratingCount upiId location')
      .lean(),
    PaymentModel.find({ bookingId: booking._id }).sort({ createdAt: -1 }).lean(),
    ReviewModel.findOne({ bookingId: booking._id }).lean(),
  ]);

  if (params.role === 'driver') {
    return {
      ...booking,
      markupPaise: undefined,
      totalPaise: undefined,
      advancePercent: undefined,
      otpCode: undefined,
      driverUpiId: driverProfile?.upiId,
      payments,
      review,
    };
  }

  if (params.role === 'customer') {
    return {
      ...booking,
      markupPaise: undefined,
      amountDuePaise: undefined,
      otpCode: ['CONFIRMED', 'ACCEPTED', 'STARTED'].includes(booking.status)
        ? booking.otpCode
        : undefined,
      driver: buildCustomerDriverSummary({
        booking,
        driverUser: drvObj,
        driverProfile,
      }),
      driverId: String(drvObj._id),
      payments,
      review,
    };
  }

  return { ...booking, driverProfile, payments, review };
}

export async function listCustomerBookings(customerId: string) {
  await expireUnansweredConfirmedBookings({ customerId });

  const bookings = await BookingModel.find({
    customerId,
    status: { $ne: 'PENDING_PAYMENT' },
  })
    .select('+otpCode')
    .populate('carId', 'make modelName registrationNumber fuel transmission photoPath')
    .populate('driverId', 'name phone')
    .sort({ createdAt: -1 })
    .lean();

  const driverIds = [...new Set(bookings.map((b) => String((b.driverId as { _id: unknown })._id)))];
  const [driverProfiles, payments, reviews] = await Promise.all([
    DriverProfileModel.find({ userId: { $in: driverIds } })
      .select('userId photoPath licenceNumber licenceExpiry ratingAvg ratingCount upiId location')
      .lean(),
    PaymentModel.find({ customerId }).sort({ createdAt: -1 }).lean(),
    ReviewModel.find({ customerId }).lean(),
  ]);

  const profileMap = new Map(driverProfiles.map((p) => [String(p.userId), p]));
  const reviewMap = new Map(reviews.map((r) => [String(r.bookingId), r]));
  const paymentsByBooking = new Map<string, typeof payments>();
  for (const p of payments) {
    const key = String(p.bookingId);
    const list = paymentsByBooking.get(key) ?? [];
    list.push(p);
    paymentsByBooking.set(key, list);
  }

  return bookings.map((b) => {
    const driverObj = b.driverId as unknown as { _id: unknown; name: string; phone?: string };
    const profile = profileMap.get(String(driverObj._id)) ?? null;

    return {
      ...b,
      markupPaise: undefined,
      amountDuePaise: undefined,
      otpCode: ['CONFIRMED', 'ACCEPTED', 'STARTED'].includes(b.status) ? b.otpCode : undefined,
      driver: buildCustomerDriverSummary({
        booking: b,
        driverUser: driverObj,
        driverProfile: profile,
      }),
      driverId: String(driverObj._id),
      payments: paymentsByBooking.get(String(b._id)) ?? [],
      review: reviewMap.get(String(b._id)) ?? null,
    };
  });
}

export async function listDriverBookings(driverId: string) {
  await expireUnansweredConfirmedBookings({ driverId });

  const [bookings, profile] = await Promise.all([
    BookingModel.find({ driverId })
      .populate('carId', 'make modelName registrationNumber fuel transmission photoPath')
      .populate('customerId', 'name phone')
      .sort({ createdAt: -1 })
      .lean(),
    DriverProfileModel.findOne({ userId: driverId }).select('upiId').lean(),
  ]);

  return bookings.map((b: IBooking | Record<string, unknown>) => ({
    ...b,
    markupPaise: undefined,
    totalPaise: undefined,
    advancePercent: undefined,
    otpCode: undefined,
    driverUpiId: profile?.upiId,
  }));
}

export async function submitReview(
  customerId: string,
  bookingId: string,
  rating: number,
  comment?: string,
) {
  const booking = await BookingModel.findOne({ _id: bookingId, customerId }).lean();
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  if (!['PAID', 'SETTLED'].includes(booking.status)) {
    throw new AppError('You can only review completed trips', 400, 'TRIP_NOT_COMPLETED');
  }

  const existing = await ReviewModel.findOne({ bookingId }).lean();
  if (existing) throw new AppError('Review already submitted', 409, 'DUPLICATE_REVIEW');

  const review = await ReviewModel.create({
    bookingId,
    customerId,
    driverId: booking.driverId,
    rating,
    comment,
  });

  const stats = await ReviewModel.aggregate<{ avg: number; count: number }>([
    { $match: { driverId: booking.driverId } },
    { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);

  if (stats[0]) {
    await DriverProfileModel.updateOne(
      { userId: booking.driverId },
      {
        $set: {
          ratingAvg: Number(stats[0].avg.toFixed(2)),
          ratingCount: stats[0].count,
        },
      },
    );
  }

  return review;
}
