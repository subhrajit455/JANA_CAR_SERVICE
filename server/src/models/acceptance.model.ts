import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { TERMS_AUDIENCES, type TermsAudience } from '../constants/enums.js';

export interface IAcceptance extends Document {
  userId: Types.ObjectId;
  audience: TermsAudience;
  termsId: Types.ObjectId;
  version: number;
  acceptedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const acceptanceSchema = new Schema<IAcceptance>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    audience: { type: String, enum: TERMS_AUDIENCES, required: true },
    termsId: { type: Schema.Types.ObjectId, ref: 'Terms', required: true },
    version: { type: Number, required: true, min: 1 },
    acceptedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'acceptances' },
);

acceptanceSchema.index({ userId: 1, audience: 1, version: 1 }, { unique: true });

export const AcceptanceModel = mongoose.model<IAcceptance>('Acceptance', acceptanceSchema);
