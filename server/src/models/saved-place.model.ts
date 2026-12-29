import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { GeoPoint } from '../types/common.types.js';

export interface ISavedPlace extends Document {
  customerId: Types.ObjectId;
  label: string;
  address: string;
  location: GeoPoint;
  createdAt: Date;
  updatedAt: Date;
}

const savedPlaceSchema = new Schema<ISavedPlace>(
  {
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    label: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    location: {
      type: { type: String, enum: ['Point'], required: true, default: 'Point' },
      coordinates: { type: [Number], required: true },
    },
  },
  { timestamps: true, collection: 'saved_places' },
);

savedPlaceSchema.index({ customerId: 1, label: 1 }, { unique: true });

export const SavedPlaceModel = mongoose.model<ISavedPlace>('SavedPlace', savedPlaceSchema);
