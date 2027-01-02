import type { Request, Response } from 'express';
import type {
  BalancePaymentMode,
  BookingStatus,
  DocumentVerificationStatus,
  SettlementDirection,
  SettlementMode,
  TermsAudience,
} from '../constants/enums.js';
import * as adminService from '../services/admin.service.js';
import * as ledgerService from '../services/ledger.service.js';
import * as settingsService from '../services/settings.service.js';
import * as termsService from '../services/terms.service.js';
import { sendSuccess } from '../utils/response.util.js';

export async function getDashboard(_req: Request, res: Response): Promise<Response> {
  const stats = await adminService.getDashboardStats();
  return sendSuccess(res, stats);
}

export async function listDrivers(req: Request, res: Response): Promise<Response> {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const drivers = await adminService.listDriversForAdmin(status);
  return sendSuccess(res, drivers);
}

export async function listLiveDrivers(_req: Request, res: Response): Promise<Response> {
  const data = await adminService.listLiveDriversForAdmin();
  return sendSuccess(res, data);
}

export async function getDriverDetails(req: Request, res: Response): Promise<Response> {
  const details = await adminService.getDriverDetailsForAdmin(String(req.params.driverId));
  return sendSuccess(res, details);
}

export async function updateDriver(req: Request, res: Response): Promise<Response> {
  const profile = await adminService.updateDriverByAdmin(
    req.user!.userId,
    String(req.params.driverId),
    req.body,
  );
  return sendSuccess(res, profile);
}

export async function createDriver(req: Request, res: Response): Promise<Response> {
  const result = await adminService.createDriverByAdmin(req.user!.userId, req.body);
  return sendSuccess(res, result, 201);
}

export async function approveDriver(req: Request, res: Response): Promise<Response> {
  const profile = await adminService.approveDriver(
    req.user!.userId,
    String(req.params.driverId),
  );
  return sendSuccess(res, profile);
}

export async function rejectDriver(req: Request, res: Response): Promise<Response> {
  const { reason } = req.body as { reason: string };
  const profile = await adminService.rejectDriver(
    req.user!.userId,
    String(req.params.driverId),
    reason,
  );
  return sendSuccess(res, profile);
}

export async function activateDriver(req: Request, res: Response): Promise<Response> {
  const profile = await adminService.setDriverActiveStatus(
    req.user!.userId,
    String(req.params.driverId),
    true,
  );
  return sendSuccess(res, profile);
}

export async function deactivateDriver(req: Request, res: Response): Promise<Response> {
  const profile = await adminService.setDriverActiveStatus(
    req.user!.userId,
    String(req.params.driverId),
    false,
  );
  return sendSuccess(res, profile);
}

export async function listCustomers(req: Request, res: Response): Promise<Response> {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const customers = await adminService.listCustomersForAdmin(search);
  return sendSuccess(res, customers);
}

export async function getCustomerDetails(req: Request, res: Response): Promise<Response> {
  const details = await adminService.getCustomerDetailsForAdmin(String(req.params.customerId));
  return sendSuccess(res, details);
}

export async function blockCustomer(req: Request, res: Response): Promise<Response> {
  const user = await adminService.setCustomerBlockStatus(
    req.user!.userId,
    String(req.params.customerId),
    true,
  );
  return sendSuccess(res, user);
}

export async function unblockCustomer(req: Request, res: Response): Promise<Response> {
  const user = await adminService.setCustomerBlockStatus(
    req.user!.userId,
    String(req.params.customerId),
    false,
  );
  return sendSuccess(res, user);
}

export async function listBookings(req: Request, res: Response): Promise<Response> {
  const bookings = await adminService.listBookingsForAdmin({
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    driverId: typeof req.query.driverId === 'string' ? req.query.driverId : undefined,
    customerId: typeof req.query.customerId === 'string' ? req.query.customerId : undefined,
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
  });
  return sendSuccess(res, bookings);
}

export async function getBookingDetails(req: Request, res: Response): Promise<Response> {
  const details = await adminService.getBookingDetailsForAdmin(String(req.params.bookingId));
  return sendSuccess(res, details);
}

export async function updateBookingStatus(req: Request, res: Response): Promise<Response> {
  const { status, reason, balanceMode } = req.body as {
    status: BookingStatus;
    reason?: string;
    balanceMode?: BalancePaymentMode;
  };
  const updated = await adminService.updateBookingStatusByAdmin({
    adminId: req.user!.userId,
    bookingId: String(req.params.bookingId),
    status,
    reason,
    balanceMode,
  });
  return sendSuccess(res, updated);
}

export async function cancelBooking(req: Request, res: Response): Promise<Response> {
  const { reason } = req.body as { reason: string };
  const booking = await adminService.cancelBookingByAdmin(
    req.user!.userId,
    String(req.params.bookingId),
    reason,
  );
  return sendSuccess(res, booking);
}

export async function getBookingPayments(req: Request, res: Response): Promise<Response> {
  const payments = await adminService.getBookingPaymentsForAdmin(String(req.params.bookingId));
  return sendSuccess(res, payments);
}

export async function getBookingLedger(req: Request, res: Response): Promise<Response> {
  const ledger = await adminService.getBookingLedgerForAdmin(String(req.params.bookingId));
  return sendSuccess(res, ledger);
}
export async function listPayments(req: Request, res: Response): Promise<Response> {
  const payments = await adminService.listPaymentsForAdmin({
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
  });
  return sendSuccess(res, payments);
}

export async function getDriverLedger(req: Request, res: Response): Promise<Response> {
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;
  const ledger = await ledgerService.getDriverLedger({
    driverId: String(req.params.driverId),
    from,
    to,
  });
  return sendSuccess(res, ledger);
}

export async function getDriverBookings(req: Request, res: Response): Promise<Response> {
  const data = await adminService.getDriverBookingsForAdmin(String(req.params.driverId), {
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
  });
  return sendSuccess(res, data);
}

export async function getDriverPayments(req: Request, res: Response): Promise<Response> {
  const data = await adminService.getDriverPaymentsForAdmin(String(req.params.driverId), {
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    type: typeof req.query.type === 'string' ? req.query.type : undefined,
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
  });
  return sendSuccess(res, data);
}

export async function getDriverDocuments(req: Request, res: Response): Promise<Response> {
  const data = await adminService.getDriverDocumentsForAdmin(String(req.params.driverId));
  return sendSuccess(res, data);
}

export async function updateDriverDocumentStatus(req: Request, res: Response): Promise<Response> {
  const { status, rejectionReason, reason } = req.body as {
    status: DocumentVerificationStatus;
    rejectionReason?: string;
    reason?: string;
  };
  const data = await adminService.updateDriverDocumentStatusByAdmin({
    adminId: req.user!.userId,
    driverId: String(req.params.driverId),
    documentId: String(req.params.documentId),
    status,
    rejectionReason: rejectionReason ?? reason,
  });
  return sendSuccess(res, data);
}

export async function getDriverEarnings(req: Request, res: Response): Promise<Response> {
  const data = await adminService.getDriverEarningsForAdmin(String(req.params.driverId), {
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
  });
  return sendSuccess(res, data);
}

export async function listSettlements(req: Request, res: Response): Promise<Response> {
  const list = await adminService.listSettlementsForAdmin({
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
  });
  return sendSuccess(res, list);
}

export async function listPayoutRequests(req: Request, res: Response): Promise<Response> {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const items = await adminService.listPayoutRequestsForAdmin(status);
  return sendSuccess(res, items);
}

export async function processPayoutRequest(req: Request, res: Response): Promise<Response> {
  const { mode, amountRupees, reference, settledDate, note } = req.body as {
    mode?: SettlementMode;
    amountRupees?: number;
    reference: string;
    settledDate?: string;
    note?: string;
  };
  const result = await adminService.processPayoutRequestByAdmin({
    adminId: req.user!.userId,
    requestId: String(req.params.requestId),
    mode,
    amountRupees,
    reference,
    settledDate,
    note,
  });
  return sendSuccess(res, result);
}

export async function rejectPayoutRequest(req: Request, res: Response): Promise<Response> {
  const { reason } = req.body as { reason: string };
  const result = await adminService.rejectPayoutRequestByAdmin({
    adminId: req.user!.userId,
    requestId: String(req.params.requestId),
    reason,
  });
  return sendSuccess(res, result);
}

export async function recordSettlement(req: Request, res: Response): Promise<Response> {
  const { driverId, direction, amountRupees, mode, reference, settledDate, note } = req.body as {
    driverId: string;
    direction: SettlementDirection;
    amountRupees: number;
    mode: SettlementMode;
    reference: string;
    settledDate: string;
    note?: string;
  };
  const settlement = await ledgerService.recordDriverSettlement({
    adminId: req.user!.userId,
    driverId,
    direction,
    amountPaise: Math.round(amountRupees * 100),
    mode,
    reference,
    settledDate: new Date(settledDate),
    note,
  });
  return sendSuccess(res, settlement, 201);
}

export async function getSettings(_req: Request, res: Response): Promise<Response> {
  const settings = await settingsService.getPlatformSettings();
  return sendSuccess(res, settings);
}

export async function updateSettings(req: Request, res: Response): Promise<Response> {
  const settings = await settingsService.updatePlatformSettings(req.user!.userId, req.body);
  return sendSuccess(res, settings);
}

export async function listTerms(_req: Request, res: Response): Promise<Response> {
  const terms = await termsService.listAllTerms();
  return sendSuccess(res, terms);
}

export async function publishTerms(req: Request, res: Response): Promise<Response> {
  const { audience, title, content } = req.body as {
    audience: TermsAudience;
    title: string;
    content: string;
  };
  const created = await termsService.publishNewTerms({
    adminId: req.user!.userId,
    audience,
    title,
    content,
  });
  return sendSuccess(res, created, 201);
}

export async function broadcastNotice(req: Request, res: Response): Promise<Response> {
  const { audience, title, message } = req.body as {
    audience: 'all' | 'customer' | 'driver';
    title: string;
    message: string;
  };
  const result = await adminService.broadcastNotice({
    adminId: req.user!.userId,
    audience,
    title,
    message,
  });
  return sendSuccess(res, result);
}

export async function exportBookingsReport(req: Request, res: Response): Promise<void> {
  const bookings = await adminService.listBookingsForAdmin({
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
  });
  const header =
    'Booking Code,Trip Type,Status,Customer,Driver,Driver Charge (INR),Markup (INR),Extra (INR),Total (INR),Advance (INR),Balance (INR),Amount Due (INR),Start Time';
  const rows = bookings.map((b) => {
    const cust = typeof b.customerId === 'object' && b.customerId && 'name' in b.customerId ? String(b.customerId.name) : '';
    const drv = typeof b.driverId === 'object' && b.driverId && 'name' in b.driverId ? String(b.driverId.name) : '';
    return [
      b.bookingCode,
      b.tripType,
      b.status,
      `"${cust.replace(/"/g, '""')}"`,
      `"${drv.replace(/"/g, '""')}"`,
      (b.driverChargePaise / 100).toFixed(2),
      (b.markupPaise / 100).toFixed(2),
      (b.extraChargePaise / 100).toFixed(2),
      (b.totalPaise / 100).toFixed(2),
      (b.advancePaise / 100).toFixed(2),
      (b.balancePaise / 100).toFixed(2),
      (b.amountDuePaise / 100).toFixed(2),
      new Date(b.startTime).toISOString(),
    ].join(',');
  });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="bookings-report.csv"');
  res.status(200).send([header, ...rows].join('\n'));
}

export async function exportPaymentsReport(req: Request, res: Response): Promise<void> {
  const payments = await adminService.listPaymentsForAdmin({
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
  });
  const header = 'Date,Booking Code,Type,Mode,Status,Amount (INR),Reference';
  const rows = payments.map((p) => {
    const bCode =
      p.bookingId && typeof p.bookingId === 'object' && 'bookingCode' in p.bookingId
        ? String((p.bookingId as { bookingCode: string }).bookingCode)
        : '';
    return [
      new Date(p.createdAt).toISOString(),
      bCode,
      p.type,
      p.mode,
      p.status,
      (p.amountPaise / 100).toFixed(2),
      `"${String(p.transactionRef).replace(/"/g, '""')}"`,
    ].join(',');
  });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="payments-report.csv"');
  res.status(200).send([header, ...rows].join('\n'));
}

export async function exportSettlementsReport(req: Request, res: Response): Promise<void> {
  const settlements = await adminService.listSettlementsForAdmin({
    from: typeof req.query.from === 'string' ? req.query.from : undefined,
    to: typeof req.query.to === 'string' ? req.query.to : undefined,
  });
  const header = 'Settled Date,Driver,Direction,Mode,Amount (INR),Reference,Note';
  const rows = settlements.map((s) => {
    const drv = typeof s.driverId === 'object' && s.driverId && 'name' in s.driverId ? String(s.driverId.name) : '';
    return [
      new Date(s.settledDate).toISOString(),
      `"${drv.replace(/"/g, '""')}"`,
      s.direction,
      s.mode,
      (s.amountPaise / 100).toFixed(2),
      `"${String(s.reference).replace(/"/g, '""')}"`,
      `"${String(s.note ?? '').replace(/"/g, '""')}"`,
    ].join(',');
  });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="settlements-report.csv"');
  res.status(200).send([header, ...rows].join('\n'));
}

export async function listAuditLogs(_req: Request, res: Response): Promise<Response> {
  const logs = await adminService.listAuditLogs();
  return sendSuccess(res, logs);
}

export async function listWhatsAppLogs(_req: Request, res: Response): Promise<Response> {
  const logs = await adminService.listWhatsAppLogs();
  return sendSuccess(res, logs);
}
