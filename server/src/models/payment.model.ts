import mongoose, { Schema, type Document, type Types } from 'mongoose';
import {
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  type PaymentStatus,
  type PaymentType,
} from '../constants/enums.js';

export interface IPayment extends Document {
  bookingId: Types.ObjectId;
  customerId: Types.ObjectId;
  type: PaymentType;
  mode: 'razorpay' | 'mock' | 'upi_qr' | 'cash';
  amountPaise: number;
  providerOrderId?: string;
  providerPaymentId?: string;
  providerRefundId?: string;
  webhookEventId?: string;
  upiId?: string;
  transactionRef: string;
  status: PaymentStatus;
  failureReason?: string;
  verifiedBy?: Types.ObjectId;
  verifiedAt?: Date;
  refundMarkedBy?: Types.ObjectId;
  refundMarkedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: PAYMENT_TYPES, required: true, default: 'advance' },
    mode: {
      type: String,
      enum: ['razorpay', 'mock', 'upi_qr', 'cash'],
      required: true,
      default: 'mock',
    },
    amountPaise: { type: Number, required: true, min: 0 },
    providerOrderId: { type: String, trim: true, index: true },
    providerPaymentId: { type: String, trim: true },
    providerRefundId: { type: String, trim: true },
    webhookEventId: { type: String, trim: true, unique: true, sparse: true },
    upiId: { type: String, trim: true },
    transactionRef: { type: String, required: true, trim: true },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'pending', index: true },
    failureReason: { type: String, trim: true },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    verifiedAt: { type: Date },
    refundMarkedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    refundMarkedAt: { type: Date },
  },
  { timestamps: true, collection: 'payments' },
);

export const PaymentModel = mongoose.model<IPayment>('Payment', paymentSchema);
