import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { GeoPoint } from '../types/common.types.js';

export interface ICustomerProfile extends Document {
  userId: Types.ObjectId;
  photoPath?: string;
  defaultAddress?: string;
  defaultLocation?: GeoPoint;
  createdAt: Date;
  updatedAt: Date;
}

const customerProfileSchema = new Schema<ICustomerProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    photoPath: { type: String, trim: true },
    defaultAddress: { type: String, trim: true },
    defaultLocation: {
      type: new Schema(
        {
          type: { type: String, enum: ['Point'], required: true },
          coordinates: { type: [Number], required: true },
        },
        { _id: false },
      ),
      required: false,
    },
  },
  { timestamps: true, collection: 'customer_profiles' },
);

customerProfileSchema.index({ defaultLocation: '2dsphere' }, { sparse: true });

export const CustomerProfileModel = mongoose.model<ICustomerProfile>(
  'CustomerProfile',
  customerProfileSchema,
);
