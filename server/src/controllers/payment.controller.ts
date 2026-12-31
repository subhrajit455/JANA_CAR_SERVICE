import type { Request, Response } from 'express';
import * as paymentService from '../services/payment.service.js';
import { sendSuccess } from '../utils/response.util.js';

export async function createOrder(req: Request, res: Response): Promise<Response> {
  const { bookingId } = req.body as { bookingId: string };
  const order = await paymentService.createAdvanceOrder(req.user!.userId, bookingId);
  return sendSuccess(res, order, 201);
}

export async function verifyCheckout(req: Request, res: Response): Promise<Response> {
  const { bookingId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body as {
    bookingId: string;
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  };
  const result = await paymentService.verifyRazorpayCheckoutPayment({
    customerId: req.user!.userId,
    bookingId,
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    razorpaySignature: razorpay_signature,
  });
  return sendSuccess(res, result);
}

export async function recordFailure(req: Request, res: Response): Promise<Response> {
  const { bookingId, orderId, paymentId, reason } = req.body as {
    bookingId: string;
    orderId: string;
    paymentId?: string;
    reason?: string;
  };
  const result = await paymentService.recordRazorpayCheckoutFailure({
    customerId: req.user!.userId,
    bookingId,
    orderId,
    paymentId,
    reason,
  });
  return sendSuccess(res, result);
}

export async function razorpayWebhook(req: Request, res: Response): Promise<Response> {
  const rawBody =
    (req as Request & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body));
  const signatureHeader = req.header('x-razorpay-signature');
  const eventIdHeader = req.header('x-razorpay-event-id');

  const result = await paymentService.handleRazorpayWebhook({
    rawBody,
    signatureHeader,
    eventIdHeader,
    body: req.body as paymentService.RazorpayWebhookBody,
  });

  return sendSuccess(res, result);
}

export async function markRefundDone(req: Request, res: Response): Promise<Response> {
  const payment = await paymentService.markRefundDoneByAdmin(
    req.user!.userId,
    String(req.params.paymentId),
  );
  return sendSuccess(res, payment);
}

export async function retryRefund(req: Request, res: Response): Promise<Response> {
  const payment = await paymentService.retryRefundByAdmin(
    req.user!.userId,
    String(req.params.paymentId),
  );
  return sendSuccess(res, payment);
}

export async function verifyByAdmin(req: Request, res: Response): Promise<Response> {
  const result = await paymentService.verifyPaymentByAdmin(
    req.user!.userId,
    String(req.params.paymentId),
  );
  return sendSuccess(res, result);
}
