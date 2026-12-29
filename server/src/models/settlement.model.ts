import mongoose, { Schema, type Document, type Types } from 'mongoose';
import {
  SETTLEMENT_DIRECTIONS,
  SETTLEMENT_MODES,
  type SettlementDirection,
  type SettlementMode,
} from '../constants/enums.js';

export interface ISettlement extends Document {
  driverId: Types.ObjectId;
  direction: SettlementDirection;
  amountPaise: number;
  mode: SettlementMode;
  reference: string;
  settledDate: Date;
  note?: string;
  ledgerIds: Types.ObjectId[];
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const settlementSchema = new Schema<ISettlement>(
  {
    driverId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    direction: { type: String, enum: SETTLEMENT_DIRECTIONS, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    mode: { type: String, enum: SETTLEMENT_MODES, required: true },
    reference: { type: String, required: true, trim: true },
    settledDate: { type: Date, required: true },
    note: { type: String, trim: true },
    ledgerIds: [{ type: Schema.Types.ObjectId, ref: 'LedgerEntry' }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'settlements' },
);

settlementSchema.index({ driverId: 1, createdAt: -1 });

export const SettlementModel = mongoose.model<ISettlement>('Settlement', settlementSchema);
