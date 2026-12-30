import mongoose, { type ClientSession } from 'mongoose';
import type { SettlementDirection, SettlementMode } from '../constants/enums.js';
import { BookingModel } from '../models/booking.model.js';
import { LedgerEntryModel, type ILedgerEntry } from '../models/ledger-entry.model.js';
import { SettlementModel, type ISettlement } from '../models/settlement.model.js';
import { AppError } from '../utils/response.util.js';
import { recordAuditLog } from './audit.service.js';
import { notifyUser } from './notification.service.js';

export async function getDriverNetDuePaise(
  driverId: string,
  session?: ClientSession,
): Promise<number> {
  const query = LedgerEntryModel.find({ driverId, settled: false }).select('amountDuePaise');
  if (session) query.session(session);
  const rows = await query.lean();
  return rows.reduce((sum, r) => sum + r.amountDuePaise, 0);
}

export async function createBookingLedgerEntry(params: {
  bookingId: string;
  driverId: string;
  advancePaise: number;
  markupPaise: number;
  driverChargePaise: number;
  extraChargePaise: number;
  amountDuePaise: number;
  description: string;
  createdBy: string;
  session?: ClientSession;
}): Promise<ILedgerEntry> {
  const existing = await LedgerEntryModel.findOne({ bookingId: params.bookingId })
    .session(params.session ?? null)
    .lean();
  if (existing) {
    return existing as unknown as ILedgerEntry;
  }

  const docs = await LedgerEntryModel.create(
    [
      {
        bookingId: params.bookingId,
        driverId: params.driverId,
        advancePaise: params.advancePaise,
        markupPaise: params.markupPaise,
        driverChargePaise: params.driverChargePaise,
        extraChargePaise: params.extraChargePaise,
        amountDuePaise: params.amountDuePaise,
        settled: false,
        description: params.description,
        createdBy: params.createdBy,
      },
    ],
    params.session ? { session: params.session } : undefined,
  );

  const created = docs[0];
  if (!created) {
    throw new AppError('Failed to create ledger entry', 500, 'LEDGER_ERROR');
  }
  return created;
}

export async function recordDriverSettlement(params: {
  adminId: string;
  driverId: string;
  direction: SettlementDirection;
  amountPaise: number;
  mode: SettlementMode;
  reference: string;
  settledDate: Date;
  note?: string;
}): Promise<ISettlement> {
  if (params.amountPaise <= 0) {
    throw new AppError('Settlement amount must be greater than zero', 400, 'INVALID_AMOUNT');
  }

  const session = await mongoose.startSession();
  let settlement: ISettlement;

  try {
    session.startTransaction();

    const unsettled = await LedgerEntryModel.find({
      driverId: params.driverId,
      settled: false,
    }).session(session);

    if (unsettled.length === 0) {
      throw new AppError('No unsettled ledger entries for this driver', 400, 'NOTHING_TO_SETTLE');
    }

    const netDue = unsettled.reduce((sum, e) => sum + e.amountDuePaise, 0);
    if (netDue > 0 && params.direction !== 'admin_to_driver') {
      throw new AppError(
        'Net balance is positive: admin must pay driver',
        400,
        'INVALID_DIRECTION',
      );
    }
    if (netDue < 0 && params.direction !== 'driver_to_admin') {
      throw new AppError(
        'Net balance is negative: driver must pay admin',
        400,
        'INVALID_DIRECTION',
      );
    }

    const ledgerIds = unsettled.map((e) => e._id);
    const docs = await SettlementModel.create(
      [
        {
          driverId: params.driverId,
          direction: params.direction,
          amountPaise: params.amountPaise,
          mode: params.mode,
          reference: params.reference,
          settledDate: params.settledDate,
          note: params.note,
          ledgerIds,
          createdBy: params.adminId,
        },
      ],
      { session },
    );

    const created = docs[0];
    if (!created) {
      throw new AppError('Failed to create settlement', 500, 'SETTLEMENT_ERROR');
    }
    settlement = created;

    await LedgerEntryModel.updateMany(
      { _id: { $in: ledgerIds } },
      { $set: { settled: true, settlementId: settlement._id } },
      { session },
    );

    const bookingIds = unsettled.map((e) => e.bookingId);
    if (bookingIds.length > 0) {
      await BookingModel.updateMany(
        { _id: { $in: bookingIds }, status: 'PAID' },
        { $set: { status: 'SETTLED' } },
        { session },
      );
    }

    await recordAuditLog({
      adminId: params.adminId,
      action: 'RECORD_SETTLEMENT',
      targetType: 'settlement',
      targetId: String(settlement._id),
      details: {
        driverId: params.driverId,
        direction: params.direction,
        amountPaise: params.amountPaise,
        mode: params.mode,
        reference: params.reference,
        ledgerCount: ledgerIds.length,
      },
      session,
    });

    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  await notifyUser({
    userId: params.driverId,
    title: 'Settlement Recorded',
    message: `Settlement of ₹${(params.amountPaise / 100).toFixed(2)} (${params.direction.replace(/_/g, ' ')}) via ${params.mode} (Ref: ${params.reference}) recorded.`,
    type: 'settlement',
    templateName: 'settlement',
    templateParams: [(params.amountPaise / 100).toFixed(2), params.mode, params.reference],
  });

  return settlement;
}

export async function getDriverLedger(params: {
  driverId: string;
  from?: string;
  to?: string;
}) {
  const filter: Record<string, unknown> = { driverId: params.driverId };
  if (params.from || params.to) {
    const dateFilter: Record<string, Date> = {};
    if (params.from) dateFilter.$gte = new Date(params.from);
    if (params.to) {
      const end = new Date(params.to);
      end.setHours(23, 59, 59, 999);
      dateFilter.$lte = end;
    }
    filter.createdAt = dateFilter;
  }

  const [entries, settlements, netDuePaise] = await Promise.all([
    LedgerEntryModel.find(filter)
      .populate('bookingId', 'bookingCode tripType status')
      .sort({ createdAt: -1, _id: -1 })
      .lean(),
    SettlementModel.find({ driverId: params.driverId }).sort({ createdAt: -1 }).lean(),
    getDriverNetDuePaise(params.driverId),
  ]);

  return { entries, settlements, netDuePaise };
}
