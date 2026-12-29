import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { OTP_PURPOSES, type OtpPurpose } from '../constants/enums.js';

export interface IOtp extends Document {
  phone: string;
  bookingId?: Types.ObjectId;
  purpose: OtpPurpose;
  otpHash: string;
  attempts: number;
  expiresAt: Date;
  usedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const otpSchema = new Schema<IOtp>(
  {
    phone: { type: String, required: true, trim: true, index: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', index: true },
    purpose: { type: String, enum: OTP_PURPOSES, required: true, index: true },
    otpHash: { type: String, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    expiresAt: { type: Date, required: true, index: true },
    usedAt: { type: Date },
  },
  { timestamps: true, collection: 'otps' },
);

export const OtpModel = mongoose.model<IOtp>('Otp', otpSchema);
