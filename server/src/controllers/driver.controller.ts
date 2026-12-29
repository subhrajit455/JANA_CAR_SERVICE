import type { Request, Response } from 'express';
import * as driverService from '../services/driver.service.js';
import * as ledgerService from '../services/ledger.service.js';
import { sendSuccess } from '../utils/response.util.js';

export async function getProfile(req: Request, res: Response): Promise<Response> {
  const data = await driverService.getDriverOwnProfile(req.user!.userId);
  return sendSuccess(res, data);
}

export async function updatePricing(req: Request, res: Response): Promise<Response> {
  const { singleTripChargeRupees, roundTripChargeRupees } = req.body as {
    singleTripChargeRupees: number;
    roundTripChargeRupees: number;
  };
  const profile = await driverService.updateDriverPricing(
    req.user!.userId,
    singleTripChargeRupees,
    roundTripChargeRupees,
  );
  return sendSuccess(res, profile);
}

export async function updateAvailability(req: Request, res: Response): Promise<Response> {
  const { isOnline, lat, lng } = req.body as {
    isOnline: boolean;
    lat?: number;
    lng?: number;
  };
  const profile = await driverService.updateDriverAvailability(
    req.user!.userId,
    isOnline,
    lat,
    lng,
  );
  return sendSuccess(res, profile);
}

export async function updateProfile(req: Request, res: Response): Promise<Response> {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const result = await driverService.updateDriverProfile(req.user!.userId, {
    ...req.body,
    photoPath: files?.photo?.[0]?.filename,
    aadhaarDocPath: files?.aadhaarDoc?.[0]?.filename,
    panDocPath: files?.panDoc?.[0]?.filename,
    licenceDocPath: files?.licenceDoc?.[0]?.filename,
  });
  return sendSuccess(res, result);
}

export async function getLedger(req: Request, res: Response): Promise<Response> {
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;
  const data = await ledgerService.getDriverLedger({
    driverId: req.user!.userId,
    from,
    to,
  });
  return sendSuccess(res, data);
}

export async function exportLedgerCsv(req: Request, res: Response): Promise<void> {
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;
  const { entries } = await ledgerService.getDriverLedger({
    driverId: req.user!.userId,
    from,
    to,
  });

  const header =
    'Date,Booking Ref,Description,Driver Charge (INR),Extra (INR),Advance (INR),Markup (INR),Amount Due (INR),Settled';
  const rows = entries.map((e) => {
    const bookingRef =
      e.bookingId && typeof e.bookingId === 'object' && 'bookingCode' in e.bookingId
        ? String((e.bookingId as { bookingCode: string }).bookingCode)
        : '-';
    const desc = `"${String(e.description).replace(/"/g, '""')}"`;
    return [
      new Date(e.createdAt).toISOString(),
      bookingRef,
      desc,
      (e.driverChargePaise / 100).toFixed(2),
      (e.extraChargePaise / 100).toFixed(2),
      (e.advancePaise / 100).toFixed(2),
      (e.markupPaise / 100).toFixed(2),
      (e.amountDuePaise / 100).toFixed(2),
      e.settled ? 'Yes' : 'No',
    ].join(',');
  });

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="driver-ledger.csv"');
  res.status(200).send([header, ...rows].join('\n'));
}
