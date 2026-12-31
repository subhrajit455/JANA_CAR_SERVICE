import mongoose, { Schema, type Document, type Types } from 'mongoose';
import {
  DOCUMENT_VERIFICATION_STATUSES,
  DRIVER_STATUSES,
  type DocumentVerificationStatus,
  type DriverDocumentKey,
  type DriverStatus,
} from '../constants/enums.js';
import type { GeoPoint } from '../types/common.types.js';

export interface IDriverAddress {
  house: string;
  street: string;
  area: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
}

export interface IDriverDocuments {
  aadhaarDocPath: string;
  panDocPath: string;
  licenceDocPath: string;
}

export interface IDriverBankDetails {
  accountHolderName: string;
  bankName: string;
  ifscCode: string;
  accountNumberEncrypted: string;
  accountNumberMasked: string;
}

export interface IDocumentVerificationEntry {
  status: DocumentVerificationStatus;
  rejectionReason?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
}

export type IDriverDocumentVerifications = Partial<
  Record<DriverDocumentKey, IDocumentVerificationEntry>
>;

export interface IDriverProfile extends Document {
  userId: Types.ObjectId;
  dob: Date;
  photoPath: string;
  aadhaarEncrypted: string;
  aadhaarMasked: string;
  panEncrypted: string;
  panMasked: string;
  licenceNumber: string;
  licenceExpiry: Date;
  documents: IDriverDocuments;
  documentVerifications?: IDriverDocumentVerifications;
  address: IDriverAddress;
  location: GeoPoint;
  upiId: string;
  bankDetails?: IDriverBankDetails;
  singleTripChargePaise: number;
  roundTripChargePaise: number;
  perKmRatePaise: number;
  hourlyRatePaise?: number;
  registrationStep: number;
  status: DriverStatus;
  rejectionReason?: string;
  isOnline: boolean;
  ratingAvg: number;
  ratingCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const documentVerificationEntrySchema = new Schema<IDocumentVerificationEntry>(
  {
    status: { type: String, enum: DOCUMENT_VERIFICATION_STATUSES, default: 'pending' },
    rejectionReason: { type: String, trim: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
  },
  { _id: false },
);

const driverProfileSchema = new Schema<IDriverProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    dob: { type: Date, required: true },
    photoPath: { type: String, required: true },
    aadhaarEncrypted: { type: String, required: true, select: false },
    aadhaarMasked: { type: String, required: true },
    panEncrypted: { type: String, required: true, select: false },
    panMasked: { type: String, required: true },
    licenceNumber: { type: String, required: true, trim: true, uppercase: true },
    licenceExpiry: { type: Date, required: true },
    documents: {
      aadhaarDocPath: { type: String, required: true },
      panDocPath: { type: String, required: true },
      licenceDocPath: { type: String, required: true },
    },
    documentVerifications: {
      aadhaar: { type: documentVerificationEntrySchema },
      pan: { type: documentVerificationEntrySchema },
      licence: { type: documentVerificationEntrySchema },
      photo: { type: documentVerificationEntrySchema },
    },
    address: {
      house: { type: String, required: true, trim: true },
      street: { type: String, required: true, trim: true },
      area: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      district: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pinCode: { type: String, required: true, trim: true },
    },
    location: {
      type: { type: String, enum: ['Point'], required: true, default: 'Point' },
      coordinates: { type: [Number], required: true },
    },
    upiId: { type: String, required: true, trim: true },
    bankDetails: {
      accountHolderName: { type: String, trim: true },
      bankName: { type: String, trim: true },
      ifscCode: { type: String, trim: true, uppercase: true },
      accountNumberEncrypted: { type: String, select: false },
      accountNumberMasked: { type: String, trim: true },
    },
    singleTripChargePaise: { type: Number, required: true, min: 0, default: 50000 },
    roundTripChargePaise: { type: Number, required: true, min: 0, default: 90000 },
    perKmRatePaise: { type: Number, required: true, min: 0, default: 0 },
    hourlyRatePaise: { type: Number, min: 0 },
    registrationStep: { type: Number, default: 6, min: 1, max: 6 },
    status: { type: String, enum: DRIVER_STATUSES, default: 'pending', index: true },
    rejectionReason: { type: String, trim: true },
    isOnline: { type: Boolean, default: false, index: true },
    ratingAvg: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: 'driver_profiles' },
);

driverProfileSchema.index({ location: '2dsphere' });
driverProfileSchema.index({ status: 1, isOnline: 1 });

export const DriverProfileModel = mongoose.model<IDriverProfile>('DriverProfile', driverProfileSchema);
