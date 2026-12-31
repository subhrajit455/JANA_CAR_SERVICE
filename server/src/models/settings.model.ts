import mongoose, { Schema, type Document } from 'mongoose';
import { MARKUP_TYPES, type MarkupType } from '../constants/enums.js';

export interface ISettings extends Document {
  key: string;
  markupType: MarkupType;
  markupValue: number; // paise if fixed, percent if percentage
  hourlyRatePaise: number;
  minimumHours: number;
  extraHourRatePaise: number;
  perKmRatePaise: number;
  advancePercent: number; // 10 to 20
  driverResponseMinutes: number;
  freeCancelHoursBeforePickup: number;
  searchRadiusKm: number;
  adminUpiId: string;
  adminUpiName: string;
  createdAt: Date;
  updatedAt: Date;
}

const settingsSchema = new Schema<ISettings>(
  {
    key: { type: String, required: true, unique: true, default: 'platform' },
    markupType: { type: String, enum: MARKUP_TYPES, required: true, default: 'fixed' },
    markupValue: { type: Number, required: true, default: 20000, min: 0 }, // ₹200 default fixed markup
    hourlyRatePaise: { type: Number, required: true, default: 25000, min: 1000 }, // ₹250/hr
    minimumHours: { type: Number, required: true, default: 2, min: 1, max: 24 },
    extraHourRatePaise: { type: Number, required: true, default: 30000, min: 0 }, // ₹300/hr overtime
    perKmRatePaise: { type: Number, required: true, default: 0, min: 0 },
    advancePercent: { type: Number, required: true, default: 20, min: 10, max: 20 },
    driverResponseMinutes: { type: Number, required: true, default: 10, min: 1, max: 60 },
    freeCancelHoursBeforePickup: { type: Number, required: true, default: 2, min: 0, max: 48 },
    searchRadiusKm: { type: Number, required: true, default: 15, min: 1, max: 200 },
    adminUpiId: { type: String, required: true, default: 'janacarservice@okaxis', trim: true },
    adminUpiName: { type: String, required: true, default: 'Jana Car Service', trim: true },
  },
  { timestamps: true, collection: 'settings' },
);

export const SettingsModel = mongoose.model<ISettings>('Settings', settingsSchema);
