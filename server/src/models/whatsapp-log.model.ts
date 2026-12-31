import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { WHATSAPP_STATUSES, type WhatsAppStatus } from '../constants/enums.js';

export interface IWhatsAppLog extends Document {
  userId?: Types.ObjectId;
  phone: string;
  templateName: string;
  message: string;
  provider: 'mock' | 'meta' | 'fast2sms';
  status: WhatsAppStatus;
  providerResponse?: string;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const whatsappLogSchema = new Schema<IWhatsAppLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    phone: { type: String, required: true, trim: true },
    templateName: { type: String, required: true, trim: true },
    message: { type: String, required: true },
    provider: { type: String, enum: ['mock', 'meta', 'fast2sms'], required: true },
    status: { type: String, enum: WHATSAPP_STATUSES, required: true },
    providerResponse: { type: String },
    errorMessage: { type: String },
  },
  { timestamps: true, collection: 'whatsapp_logs' },
);

whatsappLogSchema.index({ createdAt: -1 });

export const WhatsAppLogModel = mongoose.model<IWhatsAppLog>('WhatsAppLog', whatsappLogSchema);
