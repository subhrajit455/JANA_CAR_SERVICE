import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type PayoutRequestMethod = 'upi' | 'bank';
export type PayoutRequestStatus = 'pending' | 'processed' | 'cancelled';

export interface IPayoutRequest extends Document {
  driverId: Types.ObjectId;
  amountPaise: number;
  method: PayoutRequestMethod;
  destinationLabel: string;
  note?: string;
  status: PayoutRequestStatus;
  createdAt: Date;
  updatedAt: Date;
}

const payoutRequestSchema = new Schema<IPayoutRequest>(
  {
    driverId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amountPaise: { type: Number, required: true, min: 100 },
    method: { type: String, enum: ['upi', 'bank'], required: true },
    destinationLabel: { type: String, required: true, trim: true },
    note: { type: String, trim: true, maxlength: 240 },
    status: {
      type: String,
      enum: ['pending', 'processed', 'cancelled'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true, collection: 'payout_requests' },
);

payoutRequestSchema.index({ driverId: 1, createdAt: -1 });

export const PayoutRequestModel = mongoose.model<IPayoutRequest>(
  'PayoutRequest',
  payoutRequestSchema,
);
