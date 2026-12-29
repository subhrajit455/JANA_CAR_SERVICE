import type { ClientSession } from 'mongoose';
import { AuditLogModel } from '../models/audit-log.model.js';

export interface AuditInput {
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
  session?: ClientSession;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  await AuditLogModel.create(
    [
      {
        adminId: input.adminId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        details: input.details,
      },
    ],
    input.session ? { session: input.session } : undefined,
  );
}
