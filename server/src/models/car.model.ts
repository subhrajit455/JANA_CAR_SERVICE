import mongoose, { Schema, type Document, type Types } from 'mongoose';
import {
  FUEL_TYPES,
  TRANSMISSION_TYPES,
  type FuelType,
  type TransmissionType,
} from '../constants/enums.js';

export interface ICar extends Document {
  customerId: Types.ObjectId;
  make: string;
  modelName: string;
  registrationNumber: string;
  fuel: FuelType;
  transmission: TransmissionType;
  photoPath?: string;
  photoPaths?: string[];
  createdAt: Date;
  updatedAt: Date;
}

const carSchema = new Schema<ICar>(
  {
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    make: { type: String, required: true, trim: true },
    modelName: { type: String, required: true, trim: true },
    registrationNumber: { type: String, required: true, trim: true, uppercase: true },
    fuel: { type: String, enum: FUEL_TYPES, required: true },
    transmission: { type: String, enum: TRANSMISSION_TYPES, required: true },
    photoPath: { type: String, trim: true },
    photoPaths: { type: [String], default: [] },
  },
  { timestamps: true, collection: 'cars' },
);

carSchema.index({ customerId: 1, registrationNumber: 1 }, { unique: true });

export const CarModel = mongoose.model<ICar>('Car', carSchema);
