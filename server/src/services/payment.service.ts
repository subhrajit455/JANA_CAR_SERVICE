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

function parseRazorpayErrorMessage(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return 'Payment gateway request failed';

  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { description?: string; reason?: string; code?: string };
      message?: string;
    };
    const desc = parsed.error?.description?.trim() || parsed.message?.trim();
    const reason =
      parsed.error?.reason && parsed.error.reason !== 'NA'
        ? parsed.error.reason.replace(/_/g, ' ').trim()
        : '';

    if (desc) {
      const normalizedDesc = desc.charAt(0).toUpperCase() + desc.slice(1);
      return reason ? `${normalizedDesc} (${reason})` : normalizedDesc;
    }
    if (reason) {
      return reason.charAt(0).toUpperCase() + reason.slice(1);
    }
  } catch {
    // Plain text error fallback
  }

  return trimmed.length > 140 ? `${trimmed.slice(0, 140)}...` : trimmed;
}

async function requestRazorpayRefund(params: {
  paymentId: string;
  amountPaise: number;
  reason: string;
  bookingCode: string;
}): Promise<{ ok: true; refundId: string } | { ok: false; errorMessage: string }> {
  if (!ENV.RAZORPAY_KEY_ID || !ENV.RAZORPAY_KEY_SECRET) {
    return {
      ok: false,
      errorMessage: 'Razorpay credentials are not configured',
    };
  }

  const auth = Buffer.from(`${ENV.RAZORPAY_KEY_ID}:${ENV.RAZORPAY_KEY_SECRET}`).toString('base64');
  try {
    const res = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(params.amountPaise),
          speed: 'normal',
          notes: {
            reason: params.reason.slice(0, 200),
            bookingCode: params.bookingCode,
          },
        }),
      },
    );

    if (res.ok) {
      const json = (await res.json()) as { id: string };
      return { ok: true, refundId: json.id };
    }

    const rawError = await res.text();
    console.warn(`[Razorpay Refund Failed] ${params.bookingCode}: ${rawError}`);
    return { ok: false, errorMessage: parseRazorpayErrorMessage(rawError) };
  } catch (err) {
    return {
      ok: false,
      errorMessage: err instanceof Error ? err.message : 'Unable to reach Razorpay refund service',
    };
  }
}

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
  const shouldCreateFreshOrder =
    !orderId || (ENV.PAYMENT_PROVIDER === 'razorpay' && orderId.startsWith('order_mock_'));

  if (shouldCreateFreshOrder) {
    if (ENV.PAYMENT_PROVIDER === 'razorpay') {
      if (!ENV.RAZORPAY_KEY_ID || !ENV.RAZORPAY_KEY_SECRET) {
        throw new AppError(
          'Razorpay test credentials (RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET) are missing in server/.env',
          400,
          'PAYMENT_CONFIG_ERROR',
        );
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
        throw new AppError(
          `Razorpay order creation failed: ${parseRazorpayErrorMessage(text)}`,
          502,
          'RAZORPAY_ERROR',
        );
      }
      const json = (await res.json()) as { id: string };
      orderId = json.id;
    } else {
      orderId = `order_mock_${crypto.randomBytes(6).toString('hex')}`;
    }

    booking.razorpayOrderId = orderId;
    await booking.save();
  }

  if (!orderId) {
    throw new AppError('Failed to initialize Razorpay order', 500, 'RAZORPAY_ORDER_ERROR');
  }

  const existingPending = await PaymentModel.findOne({
    bookingId: booking._id,
    providerOrderId: orderId,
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

export function verifyCheckoutSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  if (!ENV.RAZORPAY_KEY_SECRET) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', ENV.RAZORPAY_KEY_SECRET)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(params.signature, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

async function processAdvancePaymentEvent(params: {
  bookingQuery: Record<string, unknown>;
  orderId: string;
  eventId: string;
  eventName: 'payment.captured' | 'order.paid' | 'payment.failed';
  paymentId: string;
  failureReason?: string;
}) {
  // Idempotency guard against duplicate events
  const existingEventPayment = await PaymentModel.findOne({
    webhookEventId: params.eventId,
  }).lean();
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
  const resolvedFailureReason = params.failureReason
    ? parseRazorpayErrorMessage(params.failureReason)
    : 'Payment declined or cancelled';

  try {
    session.startTransaction();

    const booking = await BookingModel.findOne(params.bookingQuery).session(session);
    if (!booking) {
      throw new AppError('Booking not found for Razorpay order', 404, 'BOOKING_NOT_FOUND');
    }

    if (booking.webhookEventIds.includes(params.eventId)) {
      duplicate = true;
      await session.commitTransaction();
      return { processed: true, duplicate: true };
    }

    bookingIdStr = String(booking._id);
    bookingCode = booking.bookingCode;
    customerId = String(booking.customerId);
    driverId = String(booking.driverId);

    if (params.eventName === 'payment.captured' || params.eventName === 'order.paid') {
      if (booking.status !== 'PENDING_PAYMENT') {
        booking.webhookEventIds.push(params.eventId);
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
      booking.razorpayPaymentId = params.paymentId;
      booking.priceLockedAt = new Date();
      booking.webhookEventIds.push(params.eventId);
      await booking.save({ session });

      const payment = await PaymentModel.findOne({
        bookingId: booking._id,
        providerOrderId: params.orderId,
        type: 'advance',
        status: 'pending',
      })
        .sort({ createdAt: -1 })
        .session(session);

      if (payment) {
        payment.status = 'paid';
        payment.providerPaymentId = params.paymentId;
        payment.webhookEventId = params.eventId;
        payment.transactionRef = params.paymentId;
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
              providerOrderId: params.orderId,
              providerPaymentId: params.paymentId,
              webhookEventId: params.eventId,
              transactionRef: params.paymentId,
              status: 'paid',
              verifiedAt: new Date(),
            },
          ],
          { session },
        );
      }
    } else if (params.eventName === 'payment.failed') {
      booking.webhookEventIds.push(params.eventId);
      await booking.save({ session });

      await PaymentModel.findOneAndUpdate(
        {
          bookingId: booking._id,
          providerOrderId: params.orderId,
          type: 'advance',
          status: 'pending',
        },
        {
          $set: {
            status: 'failed',
            providerPaymentId: params.paymentId,
            webhookEventId: params.eventId,
            failureReason: resolvedFailureReason,
          },
        },
        { sort: { createdAt: -1 }, session },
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
    await Promise.all([
      notifyUser({
        userId: customerId,
        title: 'Payment Failed',
        message: `Advance payment for ${bookingCode} failed (${resolvedFailureReason}). Please retry.`,
        type: 'failed_payment',
        bookingId: bookingIdStr,
      }),
      notifyAdmins({
        title: 'Advance Payment Failed',
        message: `Advance payment for booking ${bookingCode} failed (${resolvedFailureReason}).`,
        type: 'failed_payment',
        bookingId: bookingIdStr,
      }),
    ]);
  }

  return { processed: true, duplicate };
}

export async function verifyRazorpayCheckoutPayment(params: {
  customerId: string;
  bookingId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) {
  const valid = verifyCheckoutSignature({
    orderId: params.razorpayOrderId,
    paymentId: params.razorpayPaymentId,
    signature: params.razorpaySignature,
  });
  if (!valid) {
    throw new AppError('Invalid Razorpay payment signature', 400, 'INVALID_PAYMENT_SIGNATURE');
  }

  return processAdvancePaymentEvent({
    bookingQuery: {
      _id: params.bookingId,
      customerId: params.customerId,
      razorpayOrderId: params.razorpayOrderId,
    },
    orderId: params.razorpayOrderId,
    eventId: `checkout_verify_${params.razorpayPaymentId}`,
    eventName: 'payment.captured',
    paymentId: params.razorpayPaymentId,
  });
}

export async function recordRazorpayCheckoutFailure(params: {
  customerId: string;
  bookingId: string;
  orderId: string;
  paymentId?: string;
  reason?: string;
}) {
  const paymentId = params.paymentId || `pay_fail_${crypto.randomBytes(5).toString('hex')}`;
  return processAdvancePaymentEvent({
    bookingQuery: {
      _id: params.bookingId,
      customerId: params.customerId,
      razorpayOrderId: params.orderId,
    },
    orderId: params.orderId,
    eventId: `checkout_fail_${paymentId}_${Date.now()}`,
    eventName: 'payment.failed',
    paymentId,
    failureReason: params.reason || 'Payment declined in Razorpay checkout',
  });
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

  if (eventName !== 'payment.captured' && eventName !== 'order.paid' && eventName !== 'payment.failed') {
    return { processed: true, duplicate: false };
  }

  return processAdvancePaymentEvent({
    bookingQuery: { razorpayOrderId: orderId },
    orderId,
    eventId,
    eventName,
    paymentId,
    failureReason: paymentEntity?.error_description,
  });
}

export async function refundAdvancePayment(params: {
  booking: IBooking;
  amountPaise: number;
  reason: string;
  actorId?: string;
  session?: mongoose.ClientSession;
}): Promise<void> {
  if (params.amountPaise <= 0) return;

  let providerRefundId: string | undefined = `rfnd_mock_${crypto.randomBytes(5).toString('hex')}`;
  let refundStatus: 'refunded' | 'refund_pending' = 'refunded';
  let failureReason: string | undefined;

  if (ENV.PAYMENT_PROVIDER === 'razorpay' && params.booking.razorpayPaymentId) {
    const result = await requestRazorpayRefund({
      paymentId: params.booking.razorpayPaymentId,
      amountPaise: params.amountPaise,
      reason: params.reason,
      bookingCode: params.booking.bookingCode,
    });
    if (result.ok) {
      providerRefundId = result.refundId;
    } else {
      providerRefundId = undefined;
      refundStatus = 'refund_pending';
      failureReason = result.errorMessage;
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
        status: refundStatus,
        failureReason,
        refundMarkedBy:
          refundStatus === 'refunded' && params.actorId
            ? new mongoose.Types.ObjectId(params.actorId)
            : undefined,
        refundMarkedAt: refundStatus === 'refunded' ? new Date() : undefined,
      },
    ],
    params.session ? { session: params.session } : undefined,
  );

  if (refundStatus === 'refund_pending') {
    await notifyAdmins({
      title: 'Refund Action Required',
      message: `Automatic Razorpay refund for ${params.booking.bookingCode} could not be completed (${failureReason ?? 'gateway error'}). Please retry or mark refunded in Payments.`,
      type: 'failed_payment',
      bookingId: String(params.booking._id),
    });
  }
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

export async function retryRefundByAdmin(adminId: string, paymentId: string) {
  const payment = await PaymentModel.findById(paymentId);
  if (!payment) throw new AppError('Refund record not found', 404, 'NOT_FOUND');
  if (payment.type !== 'refund' || payment.status !== 'refund_pending') {
    throw new AppError('Payment is not pending refund', 400, 'INVALID_PAYMENT_STATUS');
  }

  const booking = await BookingModel.findById(payment.bookingId);
  if (!booking) throw new AppError('Booking not found for refund', 404, 'BOOKING_NOT_FOUND');

  let providerRefundId: string | undefined = `rfnd_mock_${crypto.randomBytes(5).toString('hex')}`;
  if (ENV.PAYMENT_PROVIDER === 'razorpay' && booking.razorpayPaymentId) {
    const result = await requestRazorpayRefund({
      paymentId: booking.razorpayPaymentId,
      amountPaise: payment.amountPaise,
      reason: booking.cancellationReason || booking.rejectionReason || 'Admin retry refund',
      bookingCode: booking.bookingCode,
    });
    if (!result.ok) {
      payment.failureReason = result.errorMessage;
      await payment.save();
      throw new AppError(
        `Razorpay refund retry failed: ${result.errorMessage}`,
        502,
        'RAZORPAY_REFUND_FAILED',
      );
    }
    providerRefundId = result.refundId;
  }

  payment.status = 'refunded';
  payment.providerRefundId = providerRefundId;
  payment.failureReason = undefined;
  payment.refundMarkedBy = new mongoose.Types.ObjectId(adminId);
  payment.refundMarkedAt = new Date();
  await payment.save();

  booking.status = 'REFUNDED';
  await booking.save();

  await recordAuditLog({
    adminId,
    action: 'RETRY_REFUND_SUCCESS',
    targetType: 'payment',
    targetId: String(payment._id),
    details: { amountPaise: payment.amountPaise, bookingId: String(booking._id), providerRefundId },
  });

  await notifyUser({
    userId: String(payment.customerId),
    title: 'Refund Completed',
    message: `Refund of ₹${(payment.amountPaise / 100).toFixed(2)} has been processed for ${booking.bookingCode}.`,
    type: 'refund',
    bookingId: String(booking._id),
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
          id: payment.providerPaymentId || `pay_admin_${paymentId}`,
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
  const result = await handleRazorpayWebhook({
    rawBody,
    signatureHeader: signature,
    eventIdHeader: eventBody.event_id,
    body: eventBody,
  });
  await PaymentModel.updateOne(
    { _id: paymentId, status: 'paid' },
    { $set: { verifiedBy: new mongoose.Types.ObjectId(adminId), verifiedAt: new Date() } },
  );
  await recordAuditLog({
    adminId,
    action: 'ADMIN_VERIFY_PAYMENT',
    targetType: 'payment',
    targetId: paymentId,
  });
  return result;
}
