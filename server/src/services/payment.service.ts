import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { ENV } from '../config/env.js';
import { BookingModel, type IBooking } from '../models/booking.model.js';
import { PaymentModel } from '../models/payment.model.js';
import { AppError } from '../utils/response.util.js';
import { recordAuditLog } from './audit.service.js';
import { assertValidTransition, generateOtpCode } from './booking.service.js';
import { notifyAdmins, notifyUser } from './notification.service.js';
import { getPlatformSettings } from './settings.service.js';

export async function createAdvanceOrder(customerId: string, bookingId: string) {
  const booking = await BookingModel.findOne({ _id: bookingId, customerId });
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  if (booking.status !== 'PENDING_PAYMENT') {
    throw new AppError(
      `Booking is already in ${booking.status} status`,
      400,
      'INVALID_BOOKING_STATUS',
    );
  }

  let orderId = booking.razorpayOrderId;
  if (!orderId) {
    if (ENV.PAYMENT_PROVIDER === 'razorpay') {
      if (!ENV.RAZORPAY_KEY_ID || !ENV.RAZORPAY_KEY_SECRET) {
        throw new AppError('Razorpay keys not configured', 500, 'PAYMENT_CONFIG_ERROR');
      }
      const auth = Buffer.from(`${ENV.RAZORPAY_KEY_ID}:${ENV.RAZORPAY_KEY_SECRET}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: booking.advancePaise,
          currency: 'INR',
          receipt: booking.bookingCode,
          notes: { bookingId: String(booking._id), bookingCode: booking.bookingCode },
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new AppError(`Razorpay order creation failed: ${text}`, 502, 'RAZORPAY_ERROR');
      }
      const json = (await res.json()) as { id: string };
      orderId = json.id;
    } else {
      orderId = `order_mock_${crypto.randomBytes(6).toString('hex')}`;
    }

    booking.razorpayOrderId = orderId;
    await booking.save();
  }

  const existingPending = await PaymentModel.findOne({
    bookingId: booking._id,
    type: 'advance',
    status: 'pending',
  });

  if (!existingPending) {
    await PaymentModel.create({
      bookingId: booking._id,
      customerId: booking.customerId,
      type: 'advance',
      mode: ENV.PAYMENT_PROVIDER === 'razorpay' ? 'razorpay' : 'mock',
      amountPaise: booking.advancePaise,
      providerOrderId: orderId,
      transactionRef: orderId,
      status: 'pending',
    });
  }

  return {
    orderId,
    amountPaise: booking.advancePaise,
    currency: 'INR',
    keyId: ENV.RAZORPAY_KEY_ID || 'rzp_test_mock',
    provider: ENV.PAYMENT_PROVIDER,
    bookingCode: booking.bookingCode,
  };
}

export interface RazorpayWebhookBody {
  event: string;
  event_id?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        error_description?: string;
      };
    };
  };
}

export function verifyRazorpaySignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
  if (!ENV.RAZORPAY_WEBHOOK_SECRET) {
    return ENV.PAYMENT_PROVIDER === 'mock';
  }
  if (!signatureHeader) return false;
  const expected = crypto
    .createHmac('sha256', ENV.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signatureHeader, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export async function handleRazorpayWebhook(params: {
  rawBody: Buffer;
  signatureHeader?: string;
  eventIdHeader?: string;
  body: RazorpayWebhookBody;
}) {
  const mustVerifySignature =
    ENV.PAYMENT_PROVIDER === 'razorpay' || Boolean(ENV.RAZORPAY_WEBHOOK_SECRET);

  if (mustVerifySignature && !verifyRazorpaySignature(params.rawBody, params.signatureHeader)) {
    throw new AppError('Invalid Razorpay webhook signature', 401, 'INVALID_WEBHOOK_SIGNATURE');
  }

  const eventName = params.body.event;
  const paymentEntity = params.body.payload?.payment?.entity;
  const orderId = paymentEntity?.order_id;
  const paymentId = paymentEntity?.id ?? `pay_mock_${crypto.randomBytes(5).toString('hex')}`;
  const eventId =
    params.eventIdHeader ||
    params.body.event_id ||
    `${eventName}:${orderId ?? 'unknown'}:${paymentId}`;

  if (!orderId) {
    throw new AppError('Missing order_id in webhook payload', 400, 'INVALID_WEBHOOK_PAYLOAD');
  }

  // Idempotency guard against duplicate webhooks
  const existingEventPayment = await PaymentModel.findOne({ webhookEventId: eventId }).lean();
  if (existingEventPayment) {
    return { processed: true, duplicate: true };
  }

  const settings = await getPlatformSettings();
  const session = await mongoose.startSession();
  let bookingCode = '';
  let bookingIdStr = '';
  let customerId = '';
  let driverId = '';
  let otpCode = '';
  let duplicate = false;
  let notifyFailure = false;
  let failureReason = '';

  try {
    session.startTransaction();

    const booking = await BookingModel.findOne({ razorpayOrderId: orderId }).session(session);
    if (!booking) {
      throw new AppError('Booking not found for Razorpay order', 404, 'BOOKING_NOT_FOUND');
    }

    if (booking.webhookEventIds.includes(eventId)) {
      duplicate = true;
      await session.commitTransaction();
      return { processed: true, duplicate: true };
    }

    bookingIdStr = String(booking._id);
    bookingCode = booking.bookingCode;
    customerId = String(booking.customerId);
    driverId = String(booking.driverId);

    if (eventName === 'payment.captured' || eventName === 'order.paid') {
      if (booking.status !== 'PENDING_PAYMENT') {
        // Already confirmed/advanced by an earlier payment event — record event ID and exit idempotently
        booking.webhookEventIds.push(eventId);
        await booking.save({ session });
        duplicate = true;
        await session.commitTransaction();
        return { processed: true, duplicate: true };
      }

      assertValidTransition(booking.status, 'CONFIRMED');
      otpCode = generateOtpCode();
      booking.status = 'CONFIRMED';
      booking.otpCode = otpCode;
      booking.otpAttempts = 0;
      booking.otpExpiresAt = new Date(
        Math.max(booking.expectedEndTime.getTime(), Date.now() + 60 * 60 * 1000),
      );
      booking.responseDeadlineAt = new Date(
        Date.now() + settings.driverResponseMinutes * 60 * 1000,
      );
      booking.razorpayPaymentId = paymentId;
      booking.priceLockedAt = new Date();
      booking.webhookEventIds.push(eventId);
      await booking.save({ session });

      const payment = await PaymentModel.findOne({
        bookingId: booking._id,
        providerOrderId: orderId,
        type: 'advance',
      }).session(session);

      if (payment) {
        payment.status = 'paid';
        payment.providerPaymentId = paymentId;
        payment.webhookEventId = eventId;
        payment.transactionRef = paymentId;
        payment.verifiedAt = new Date();
        await payment.save({ session });
      } else {
        await PaymentModel.create(
          [
            {
              bookingId: booking._id,
              customerId: booking.customerId,
              type: 'advance',
              mode: ENV.PAYMENT_PROVIDER === 'razorpay' ? 'razorpay' : 'mock',
              amountPaise: booking.advancePaise,
              providerOrderId: orderId,
              providerPaymentId: paymentId,
              webhookEventId: eventId,
              transactionRef: paymentId,
              status: 'paid',
              verifiedAt: new Date(),
            },
          ],
          { session },
        );
      }
    } else if (eventName === 'payment.failed') {
      failureReason = paymentEntity?.error_description || 'Payment declined or cancelled';
      booking.webhookEventIds.push(eventId);
      await booking.save({ session });

      await PaymentModel.findOneAndUpdate(
        { bookingId: booking._id, providerOrderId: orderId, type: 'advance' },
        {
          $set: {
            status: 'failed',
            providerPaymentId: paymentId,
            webhookEventId: eventId,
            failureReason,
          },
        },
        { session },
      );
      notifyFailure = true;
    }

    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  if (!duplicate && !notifyFailure && otpCode) {
    await Promise.all([
      notifyUser({
        userId: customerId,
        title: 'Booking Confirmed',
        message: `Advance payment confirmed for ${bookingCode}. Your Start OTP is ${otpCode}.`,
        type: 'booking_confirmed',
        bookingId: bookingIdStr,
      }),
      notifyUser({
        userId: driverId,
        title: 'New Booking Request',
        message: `New confirmed booking ${bookingCode}. Please accept within ${settings.driverResponseMinutes} minutes.`,
        type: 'new_request',
        bookingId: bookingIdStr,
      }),
      notifyAdmins({
        title: 'New Confirmed Booking',
        message: `Booking ${bookingCode} advance payment captured.`,
        type: 'new_booking',
        bookingId: bookingIdStr,
      }),
    ]);
  } else if (notifyFailure) {
    await notifyUser({
      userId: customerId,
      title: 'Payment Failed',
      message: `Advance payment for ${bookingCode} failed (${failureReason}). Please retry.`,
      type: 'failed_payment',
      bookingId: bookingIdStr,
    });
  }

  return { processed: true, duplicate };
}

export async function refundAdvancePayment(params: {
  booking: IBooking;
  amountPaise: number;
  reason: string;
  actorId?: string;
  session?: mongoose.ClientSession;
}): Promise<void> {
  if (params.amountPaise <= 0) return;

  let providerRefundId = `rfnd_mock_${crypto.randomBytes(5).toString('hex')}`;
  if (ENV.PAYMENT_PROVIDER === 'razorpay' && params.booking.razorpayPaymentId) {
    const auth = Buffer.from(`${ENV.RAZORPAY_KEY_ID}:${ENV.RAZORPAY_KEY_SECRET}`).toString('base64');
    const res = await fetch(
      `https://api.razorpay.com/v1/payments/${params.booking.razorpayPaymentId}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: params.amountPaise,
          notes: { reason: params.reason, bookingCode: params.booking.bookingCode },
        }),
      },
    );
    if (res.ok) {
      const json = (await res.json()) as { id: string };
      providerRefundId = json.id;
    }
  }

  await PaymentModel.create(
    [
      {
        bookingId: params.booking._id,
        customerId: params.booking.customerId,
        type: 'refund',
        mode: ENV.PAYMENT_PROVIDER === 'razorpay' ? 'razorpay' : 'mock',
        amountPaise: params.amountPaise,
        providerRefundId,
        transactionRef: `RFND-${params.booking.bookingCode}`,
        status: 'refunded',
        refundMarkedBy: params.actorId ? new mongoose.Types.ObjectId(params.actorId) : undefined,
        refundMarkedAt: new Date(),
      },
    ],
    params.session ? { session: params.session } : undefined,
  );
}

export async function markRefundDoneByAdmin(adminId: string, paymentId: string) {
  const payment = await PaymentModel.findById(paymentId);
  if (!payment) throw new AppError('Refund record not found', 404, 'NOT_FOUND');
  if (payment.status !== 'refund_pending') {
    throw new AppError('Payment is not pending refund', 400, 'INVALID_PAYMENT_STATUS');
  }

  payment.status = 'refunded';
  payment.refundMarkedBy = new mongoose.Types.ObjectId(adminId);
  payment.refundMarkedAt = new Date();
  await payment.save();

  await BookingModel.updateOne({ _id: payment.bookingId }, { $set: { status: 'REFUNDED' } });

  await recordAuditLog({
    adminId,
    action: 'MARK_REFUND_DONE',
    targetType: 'payment',
    targetId: String(payment._id),
    details: { amountPaise: payment.amountPaise, bookingId: String(payment.bookingId) },
  });

  await notifyUser({
    userId: String(payment.customerId),
    title: 'Refund Completed',
    message: `Refund of ₹${(payment.amountPaise / 100).toFixed(2)} has been processed.`,
    type: 'refund',
    bookingId: String(payment.bookingId),
  });

  return payment;
}

// Legacy compatibility wrapper for unit tests if needed
export async function submitCustomerPayment(params: {
  customerId: string;
  bookingId: string;
  transactionRef: string;
}) {
  return createAdvanceOrder(params.customerId, params.bookingId);
}

export async function verifyPaymentByAdmin(adminId: string, paymentId: string) {
  const payment = await PaymentModel.findById(paymentId).lean();
  if (!payment || !payment.providerOrderId) {
    throw new AppError('Payment order not found', 404, 'NOT_FOUND');
  }
  const eventBody: RazorpayWebhookBody = {
    event: 'payment.captured',
    event_id: `admin_verify_${paymentId}`,
    payload: {
      payment: {
        entity: {
          id: `pay_admin_${paymentId}`,
          order_id: payment.providerOrderId,
          amount: payment.amountPaise,
        },
      },
    },
  };
  const rawBody = Buffer.from(JSON.stringify(eventBody));
  const signature = ENV.RAZORPAY_WEBHOOK_SECRET
    ? crypto.createHmac('sha256', ENV.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex')
    : undefined;
  await handleRazorpayWebhook({
    rawBody,
    signatureHeader: signature,
    eventIdHeader: eventBody.event_id,
    body: eventBody,
  });
  await recordAuditLog({
    adminId,
    action: 'ADMIN_VERIFY_PAYMENT',
    targetType: 'payment',
    targetId: paymentId,
  });
}
