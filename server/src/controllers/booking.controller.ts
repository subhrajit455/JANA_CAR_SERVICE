import type { Request, Response } from 'express';
import * as bookingService from '../services/booking.service.js';
import { sendSuccess } from '../utils/response.util.js';

export async function createBooking(req: Request, res: Response): Promise<Response> {
  const booking = await bookingService.createBooking({
    customerId: req.user!.userId,
    ...req.body,
  });
  return sendSuccess(res, booking, 201);
}

export async function listMyBookings(req: Request, res: Response): Promise<Response> {
  if (req.user!.role === 'driver') {
    const bookings = await bookingService.listDriverBookings(req.user!.userId);
    return sendSuccess(res, bookings);
  }
  const bookings = await bookingService.listCustomerBookings(req.user!.userId);
  return sendSuccess(res, bookings);
}

export async function getBookingDetail(req: Request, res: Response): Promise<Response> {
  const booking = await bookingService.getBookingByIdForUser({
    bookingId: String(req.params.bookingId),
    userId: req.user!.userId,
    role: req.user!.role,
  });
  return sendSuccess(res, booking);
}

export async function acceptBooking(req: Request, res: Response): Promise<Response> {
  const booking = await bookingService.driverAcceptBooking(
    req.user!.userId,
    String(req.params.bookingId),
  );
  return sendSuccess(res, booking);
}

export async function rejectBooking(req: Request, res: Response): Promise<Response> {
  const { reason } = req.body as { reason: string };
  const booking = await bookingService.driverRejectBooking(
    req.user!.userId,
    String(req.params.bookingId),
    reason,
  );
  return sendSuccess(res, booking);
}

export async function driverArriving(req: Request, res: Response): Promise<Response> {
  const result = await bookingService.driverArriving(
    req.user!.userId,
    String(req.params.bookingId),
  );
  return sendSuccess(res, result);
}

export async function updateLiveLocation(req: Request, res: Response): Promise<Response> {
  const { lat, lng } = req.body as { lat: number; lng: number };
  const booking = await bookingService.updateBookingLiveLocation(
    req.user!.userId,
    String(req.params.bookingId),
    lat,
    lng,
  );
  return sendSuccess(res, booking);
}

export async function startTrip(req: Request, res: Response): Promise<Response> {
  const { otp } = req.body as { otp: string };
  const booking = await bookingService.driverStartTrip(
    req.user!.userId,
    String(req.params.bookingId),
    otp,
  );
  return sendSuccess(res, booking);
}

export async function endTrip(req: Request, res: Response): Promise<Response> {
  const booking = await bookingService.driverEndTrip(
    req.user!.userId,
    String(req.params.bookingId),
  );
  return sendSuccess(res, booking);
}

export async function initiateCash(req: Request, res: Response): Promise<Response> {
  const result = await bookingService.initiateCashCollection(
    req.user!.userId,
    String(req.params.bookingId),
  );
  return sendSuccess(res, result);
}

export async function confirmCash(req: Request, res: Response): Promise<Response> {
  const { otp } = req.body as { otp: string };
  const booking = await bookingService.confirmCashCollection(
    req.user!.userId,
    String(req.params.bookingId),
    otp,
  );
  return sendSuccess(res, booking);
}

export async function confirmQr(req: Request, res: Response): Promise<Response> {
  const booking = await bookingService.confirmBalancePaid({
    bookingId: String(req.params.bookingId),
    driverId: req.user!.userId,
    mode: 'qr',
  });
  return sendSuccess(res, booking);
}

export async function cancelBooking(req: Request, res: Response): Promise<Response> {
  const { reason } = req.body as { reason: string };
  const booking = await bookingService.cancelBooking({
    bookingId: String(req.params.bookingId),
    actorId: req.user!.userId,
    actorRole: req.user!.role === 'admin' ? 'admin' : 'customer',
    reason,
  });
  return sendSuccess(res, booking);
}

export async function requestCancellation(req: Request, res: Response): Promise<Response> {
  const { reason } = req.body as { reason: string };
  const result = await bookingService.requestBookingCancellation({
    bookingId: String(req.params.bookingId),
    customerId: req.user!.userId,
    reason,
  });
  return sendSuccess(res, result);
}

export async function submitReview(req: Request, res: Response): Promise<Response> {
  const { rating, comment } = req.body as { rating: number; comment?: string };
  const review = await bookingService.submitReview(
    req.user!.userId,
    String(req.params.bookingId),
    rating,
    comment,
  );
  return sendSuccess(res, review, 201);
}
