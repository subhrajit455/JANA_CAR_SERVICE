import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { TERMS_AUDIENCES, type TermsAudience } from '../constants/enums.js';

export interface ITerms extends Document {
  audience: TermsAudience;
  version: number;
  title: string;
  content: string;
  isActive: boolean;
  publishedBy?: Types.ObjectId;
  publishedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const termsSchema = new Schema<ITerms>(
  {
    audience: { type: String, enum: TERMS_AUDIENCES, required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true },
    content: { type: String, required: true },
    isActive: { type: Boolean, default: true, index: true },
    publishedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    publishedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'terms' },
);

termsSchema.index({ audience: 1, version: 1 }, { unique: true });

export const TermsModel = mongoose.model<ITerms>('Terms', termsSchema);
