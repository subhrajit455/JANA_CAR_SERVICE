import mongoose, { Schema, type Document, type Types } from 'mongoose';
import {
  BALANCE_PAYMENT_MODES,
  BOOKING_STATUSES,
  TRIP_TYPES,
  type BalancePaymentMode,
  type BookingStatus,
  type TripType,
} from '../constants/enums.js';
import type { GeoPoint } from '../types/common.types.js';

export interface IBooking extends Document {
  bookingCode: string;
  customerId: Types.ObjectId;
  driverId: Types.ObjectId;
  carId: Types.ObjectId;
  tripType: TripType;
  pickupAddress: string;
  pickupLocation: GeoPoint;
  dropAddress: string;
  dropLocation: GeoPoint;
  startTime: Date;
  expectedHours: number;
  expectedEndTime: Date;
  actualStartTime?: Date;
  actualEndTime?: Date;
  bookedHours: number;
  distanceKm: number;
  perKmRatePaise: number;
  driverChargePaise: number;
  markupPaise: number;
  totalPaise: number;
  advancePercent: number;
  advancePaise: number;
  extraHourRatePaise: number;
  extraHours: number;
  extraChargePaise: number;
  balancePaise: number;
  amountDuePaise: number;
  balanceMode?: BalancePaymentMode;
  status: BookingStatus;
  otpCode?: string;
  otpAttempts: number;
  otpExpiresAt?: Date;
  responseDeadlineAt?: Date;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  webhookEventIds: string[];
  refundAmountPaise: number;
  liveLocation?: GeoPoint;
  liveLocationUpdatedAt?: Date;
  priceLockedAt?: Date;
  rejectionReason?: string;
  cancellationReason?: string;
  cancelledBy?: 'customer' | 'admin' | 'system';
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    bookingCode: { type: String, required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    carId: { type: Schema.Types.ObjectId, ref: 'Car', required: true },
    tripType: { type: String, enum: TRIP_TYPES, required: true, default: 'hourly' },
    pickupAddress: { type: String, required: true, trim: true },
    pickupLocation: {
      type: { type: String, enum: ['Point'], required: true, default: 'Point' },
      coordinates: { type: [Number], required: true },
    },
    dropAddress: { type: String, required: true, trim: true },
    dropLocation: {
      type: { type: String, enum: ['Point'], required: true, default: 'Point' },
      coordinates: { type: [Number], required: true },
    },
    startTime: { type: Date, required: true, index: true },
    expectedHours: { type: Number, required: true, min: 1 },
    expectedEndTime: { type: Date, required: true },
    actualStartTime: { type: Date },
    actualEndTime: { type: Date },
    bookedHours: { type: Number, required: true, min: 1 },
    distanceKm: { type: Number, required: true, min: 0, default: 0 },
    perKmRatePaise: { type: Number, required: true, min: 0, default: 0 },
    driverChargePaise: { type: Number, required: true, min: 0 },
    markupPaise: { type: Number, required: true, min: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
    advancePercent: { type: Number, required: true, min: 10, max: 20 },
    advancePaise: { type: Number, required: true, min: 0 },
    extraHourRatePaise: { type: Number, required: true, min: 0, default: 0 },
    extraHours: { type: Number, default: 0, min: 0 },
    extraChargePaise: { type: Number, default: 0, min: 0 },
    balancePaise: { type: Number, required: true, min: 0 },
    amountDuePaise: { type: Number, required: true },
    balanceMode: { type: String, enum: BALANCE_PAYMENT_MODES },
    status: { type: String, enum: BOOKING_STATUSES, default: 'PENDING_PAYMENT', index: true },
    otpCode: { type: String, select: false },
    otpAttempts: { type: Number, default: 0 },
    otpExpiresAt: { type: Date },
    responseDeadlineAt: { type: Date },
    razorpayOrderId: { type: String, trim: true, index: true },
    razorpayPaymentId: { type: String, trim: true },
    webhookEventIds: { type: [String], default: [] },
    refundAmountPaise: { type: Number, default: 0, min: 0 },
    liveLocation: {
      type: new Schema(
        {
          type: { type: String, enum: ['Point'], required: true },
          coordinates: { type: [Number], required: true },
        },
        { _id: false },
      ),
      required: false,
    },
    liveLocationUpdatedAt: { type: Date },
    priceLockedAt: { type: Date },
    rejectionReason: { type: String, trim: true },
    cancellationReason: { type: String, trim: true },
    cancelledBy: { type: String, enum: ['customer', 'admin', 'system'] },
  },
  { timestamps: true, collection: 'bookings' },
);

bookingSchema.index({ pickupLocation: '2dsphere' });
bookingSchema.index({ driverId: 1, startTime: 1, expectedEndTime: 1 });
bookingSchema.index({ customerId: 1, createdAt: -1 });

export const BookingModel = mongoose.model<IBooking>('Booking', bookingSchema);
