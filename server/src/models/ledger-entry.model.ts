import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ILedgerEntry extends Document {
  bookingId: Types.ObjectId;
  driverId: Types.ObjectId;
  advancePaise: number;
  markupPaise: number;
  driverChargePaise: number;
  extraChargePaise: number;
  amountDuePaise: number; // advance - markup (+: admin owes driver, -: driver owes admin)
  settled: boolean;
  settlementId?: Types.ObjectId;
  description: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ledgerEntrySchema = new Schema<ILedgerEntry>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    advancePaise: { type: Number, required: true, min: 0 },
    markupPaise: { type: Number, required: true, min: 0 },
    driverChargePaise: { type: Number, required: true, min: 0 },
    extraChargePaise: { type: Number, default: 0, min: 0 },
    amountDuePaise: { type: Number, required: true },
    settled: { type: Boolean, default: false, index: true },
    settlementId: { type: Schema.Types.ObjectId, ref: 'Settlement' },
    description: { type: String, required: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'ledger' },
);

ledgerEntrySchema.index({ driverId: 1, settled: 1, createdAt: -1 });

export const LedgerEntryModel = mongoose.model<ILedgerEntry>('LedgerEntry', ledgerEntrySchema);
