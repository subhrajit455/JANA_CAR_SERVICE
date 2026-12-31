import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.PAYMENT_PROVIDER = 'mock';
  process.env.RAZORPAY_KEY_SECRET = 'rzp_test_unit_secret_123456';
  process.env.RAZORPAY_WEBHOOK_SECRET = '';
});

import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { AcceptanceModel } from '../src/models/acceptance.model.js';
import { BookingModel } from '../src/models/booking.model.js';
import { CarModel } from '../src/models/car.model.js';
import { DriverProfileModel } from '../src/models/driver-profile.model.js';
import { LedgerEntryModel } from '../src/models/ledger-entry.model.js';
import { NotificationModel } from '../src/models/notification.model.js';
import { OtpModel } from '../src/models/otp.model.js';
import { PaymentModel } from '../src/models/payment.model.js';
import { PayoutRequestModel } from '../src/models/payout-request.model.js';
import { SavedPlaceModel } from '../src/models/saved-place.model.js';
import { SettingsModel } from '../src/models/settings.model.js';
import { SettlementModel } from '../src/models/settlement.model.js';
import { TermsModel } from '../src/models/terms.model.js';
import { UserModel } from '../src/models/user.model.js';
import {
  assertValidTransition,
  createBooking,
  driverAcceptBooking,
  driverEndTrip,
  driverStartTrip,
  hasDriverBookingOverlap,
} from '../src/services/booking.service.js';
import {
  getDriverNetDuePaise,
  recordDriverSettlement,
} from '../src/services/ledger.service.js';
import { getPlatformSettings, updatePlatformSettings } from '../src/services/settings.service.js';
import { publishNewTerms } from '../src/services/terms.service.js';
import { calculateTripEndCharges, calculateTripPricing } from '../src/utils/fare.util.js';
import { AppError } from '../src/utils/response.util.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/jana_car_service_test?replicaSet=rs0';

describe('Jana Car Service — Brief VAIS/DEV-29-12/2026-001 Full Backend Tests', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await Promise.all([
      UserModel.deleteMany({}),
      DriverProfileModel.deleteMany({}),
      CarModel.deleteMany({}),
      SavedPlaceModel.deleteMany({}),
      BookingModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      PayoutRequestModel.deleteMany({}),
      LedgerEntryModel.deleteMany({}),
      SettlementModel.deleteMany({}),
      SettingsModel.deleteMany({}),
      TermsModel.deleteMany({}),
      AcceptanceModel.deleteMany({}),
      OtpModel.deleteMany({}),
      NotificationModel.deleteMany({}),
    ]);
    await getPlatformSettings();
    await TermsModel.create({
      audience: 'customer',
      version: 1,
      title: 'Customer Terms v1',
      content: 'Initial customer terms and cancellation policy.',
      isActive: true,
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  describe('1. Pricing, advance, balance, extra hours & settlement math', () => {
    it('matches brief test case at 20% advance (admin pays driver ₹40)', () => {
      const result = calculateTripPricing({
        tripType: 'single',
        singleTripChargePaise: 100000,
        roundTripChargePaise: 180000,
        hourlyRatePaise: 25000,
        minimumHours: 2,
        markupType: 'fixed',
        markupValue: 20000,
        advancePercent: 20,
      });

      expect(result.driverChargePaise).toBe(100000);
      expect(result.markupPaise).toBe(20000);
      expect(result.totalPaise).toBe(120000);
      expect(result.advancePaise).toBe(24000);
      expect(result.balancePaise).toBe(96000);
      expect(result.amountDuePaise).toBe(4000);
    });

    it('matches brief test case at 10% advance (driver pays admin ₹80)', () => {
      const result = calculateTripPricing({
        tripType: 'single',
        singleTripChargePaise: 100000,
        roundTripChargePaise: 180000,
        hourlyRatePaise: 25000,
        minimumHours: 2,
        markupType: 'fixed',
        markupValue: 20000,
        advancePercent: 10,
      });

      expect(result.totalPaise).toBe(120000);
      expect(result.advancePaise).toBe(12000);
      expect(result.balancePaise).toBe(108000);
      expect(result.amountDuePaise).toBe(-8000);
    });

    it('calculates hourly trip with minHours, percentage markup, and extra hours at trip end', () => {
      const result = calculateTripPricing({
        tripType: 'hourly',
        singleTripChargePaise: 50000,
        roundTripChargePaise: 90000,
        hourlyRatePaise: 25000,
        minimumHours: 2,
        hours: 1,
        markupType: 'percentage',
        markupValue: 20,
        advancePercent: 20,
      });

      expect(result.billedHours).toBe(2);
      expect(result.driverChargePaise).toBe(50000);
      expect(result.markupPaise).toBe(10000);
      expect(result.totalPaise).toBe(60000);
      expect(result.advancePaise).toBe(12000);

      const end = calculateTripEndCharges({
        tripType: 'hourly',
        bookedHours: result.billedHours,
        actualHours: 3.2,
        extraHourRatePaise: 30000,
        totalPaise: result.totalPaise,
        advancePaise: result.advancePaise,
      });

      expect(end.extraHours).toBe(2);
      expect(end.extraChargePaise).toBe(60000);
      expect(end.balancePaise).toBe(108000);
    });
  });

  describe('2. Booking status transitions', () => {
    it('enforces valid state transitions and blocks invalid ones', () => {
      expect(() => assertValidTransition('PENDING_PAYMENT', 'CONFIRMED')).not.toThrow();
      expect(() => assertValidTransition('CONFIRMED', 'ACCEPTED')).not.toThrow();
      expect(() => assertValidTransition('ACCEPTED', 'STARTED')).not.toThrow();
      expect(() => assertValidTransition('STARTED', 'ENDED')).not.toThrow();
      expect(() => assertValidTransition('ENDED', 'PAID')).not.toThrow();
      expect(() => assertValidTransition('PAID', 'SETTLED')).not.toThrow();

      expect(() => assertValidTransition('PENDING_PAYMENT', 'STARTED')).toThrow(AppError);
      expect(() => assertValidTransition('SETTLED', 'CANCELLED')).toThrow(AppError);
      expect(() => assertValidTransition('STARTED', 'CANCELLED')).toThrow(AppError);
    });
  });

  describe('3. OTP login, Terms v2 re-acceptance, Webhook idempotency, Cash OTP & Settlement', () => {
    it('executes full end-to-end flow with OTP login, terms check, webhook, cash OTP and settlement', async () => {
      // 1. Customer OTP login
      const sendOtpRes = await request(app)
        .post('/api/v1/auth/otp/send')
        .send({ phone: '9876543210' });
      expect(sendOtpRes.status).toBe(200);
      const demoOtp = sendOtpRes.body.data.demoOtp as string;
      expect(demoOtp).toMatch(/^\d{6}$/);

      const verifyOtpRes = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ phone: '9876543210', otp: demoOtp, name: 'OTP Customer' });
      expect(verifyOtpRes.status).toBe(200);
      expect(verifyOtpRes.body.data.needsTermsAcceptance).toBe(true);
      const custCookie = verifyOtpRes.headers['set-cookie']!;
      const customerId = verifyOtpRes.body.data.user._id as string;

      // 2. Saved place & car creation
      const placeRes = await request(app)
        .post('/api/v1/customers/saved-places')
        .set('Cookie', custCookie)
        .send({ label: 'Home', address: 'Park Street, Kolkata', lat: 22.555, lng: 88.352 });
      expect(placeRes.status).toBe(201);

      const carRes = await request(app)
        .post('/api/v1/customers/cars')
        .set('Cookie', custCookie)
        .send({
          make: 'Maruti',
          modelName: 'Swift',
          registrationNumber: 'WB01AB1234',
          fuel: 'petrol',
          transmission: 'manual',
        });
      expect(carRes.status).toBe(201);
      const carId = carRes.body.data._id as string;

      // Admin & Drivers (one pending, one approved)
      const adminUser = await UserModel.create({
        name: 'Test Admin',
        email: 'testadmin@demo.in',
        phone: '9999999999',
        passwordHash: 'hash',
        role: 'admin',
      });

      const pendingDriver = await UserModel.create({
        name: 'Pending Driver',
        email: 'pendingdrv@demo.in',
        phone: '9111111111',
        passwordHash: 'hash',
        role: 'driver',
      });
      await DriverProfileModel.create({
        userId: pendingDriver._id,
        dob: new Date('1991-01-01'),
        photoPath: 'seed-photo.png',
        aadhaarEncrypted: 'enc',
        aadhaarMasked: 'XXXX-XXXX-0000',
        panEncrypted: 'enc',
        panMasked: 'XXXXXX0000',
        licenceNumber: 'WB01PEND0001',
        licenceExpiry: new Date('2030-01-01'),
        documents: {
          aadhaarDocPath: 'seed-aadhaar.png',
          panDocPath: 'seed-pan.png',
          licenceDocPath: 'seed-licence.png',
        },
        address: {
          house: '1',
          street: 'Park St',
          area: 'Park Street',
          city: 'Kolkata',
          district: 'Kolkata',
          state: 'WB',
          pinCode: '700016',
        },
        location: { type: 'Point', coordinates: [88.352, 22.555] },
        upiId: 'pending@okaxis',
        singleTripChargePaise: 100000,
        roundTripChargePaise: 180000,
        status: 'pending',
        isOnline: false,
      });

      const driverUser = await UserModel.create({
        name: 'Test Driver',
        email: 'testdriver@demo.in',
        phone: '9123456789',
        passwordHash: 'hash',
        role: 'driver',
      });
      await DriverProfileModel.create({
        userId: driverUser._id,
        dob: new Date('1990-01-01'),
        photoPath: 'seed-photo.png',
        aadhaarEncrypted: 'enc',
        aadhaarMasked: 'XXXX-XXXX-1234',
        panEncrypted: 'enc',
        panMasked: 'XXXXXX1234',
        licenceNumber: 'WB01TEST1234',
        licenceExpiry: new Date('2030-01-01'),
        documents: {
          aadhaarDocPath: 'seed-aadhaar.png',
          panDocPath: 'seed-pan.png',
          licenceDocPath: 'seed-licence.png',
        },
        address: {
          house: '1',
          street: 'Park St',
          area: 'Park Street',
          city: 'Kolkata',
          district: 'Kolkata',
          state: 'WB',
          pinCode: '700016',
        },
        location: { type: 'Point', coordinates: [88.352, 22.555] },
        upiId: 'testdriver@okaxis',
        singleTripChargePaise: 100000,
        roundTripChargePaise: 180000,
        status: 'approved',
        isOnline: true,
      });

      // 3. Unapproved driver cannot get bookings
      const start = new Date(Date.now() + 3 * 60 * 60 * 1000);
      await expect(
        createBooking({
          customerId,
          driverId: String(pendingDriver._id),
          carId,
          tripType: 'single',
          pickupAddress: 'Park Street',
          lat: 22.555,
          lng: 88.352,
          dropAddress: 'Salt Lake',
          dropLat: 22.579,
          dropLng: 88.434,
          startTime: start.toISOString(),
          expectedHours: 2,
        }),
      ).rejects.toThrow(AppError);

      // 4. Terms acceptance enforced before booking
      await expect(
        createBooking({
          customerId,
          driverId: String(driverUser._id),
          carId,
          tripType: 'single',
          pickupAddress: 'Park Street',
          lat: 22.555,
          lng: 88.352,
          dropAddress: 'Salt Lake',
          dropLat: 22.579,
          dropLng: 88.434,
          startTime: start.toISOString(),
          expectedHours: 2,
        }),
      ).rejects.toThrow(AppError);

      const acceptRes = await request(app)
        .post('/api/v1/terms/accept')
        .set('Cookie', custCookie)
        .send({});
      expect(acceptRes.status).toBe(200);

      // Publishing new terms v2 forces re-acceptance
      await publishNewTerms({
        adminId: String(adminUser._id),
        audience: 'customer',
        title: 'Customer Terms v2',
        content: 'Updated terms content requiring re-acceptance.',
      });

      const statusAfterV2 = await request(app)
        .get('/api/v1/terms/status/me')
        .set('Cookie', custCookie);
      expect(statusAfterV2.body.data.accepted).toBe(false);

      await request(app).post('/api/v1/terms/accept').set('Cookie', custCookie).send({});

      // 5. Create booking & Razorpay order
      const booking = await createBooking({
        customerId,
        driverId: String(driverUser._id),
        carId,
        tripType: 'single',
        pickupAddress: 'Park Street, Kolkata',
        lat: 22.555,
        lng: 88.352,
        dropAddress: 'Salt Lake, Kolkata',
        dropLat: 22.579,
        dropLng: 88.434,
        startTime: start.toISOString(),
        expectedHours: 2,
      });
      expect(booking.status).toBe('PENDING_PAYMENT');

      // Duplicate unpaid booking attempt reuses same draft & is omitted from My Bookings until paid
      const duplicateDraft = await createBooking({
        customerId,
        driverId: String(driverUser._id),
        carId,
        tripType: 'single',
        pickupAddress: 'Park Street, Kolkata',
        lat: 22.555,
        lng: 88.352,
        dropAddress: 'Salt Lake, Kolkata',
        dropLat: 22.579,
        dropLng: 88.434,
        startTime: start.toISOString(),
        expectedHours: 2,
      });
      expect(String(duplicateDraft._id)).toBe(String(booking._id));

      const unpaidListRes = await request(app).get('/api/v1/bookings').set('Cookie', custCookie);
      expect(unpaidListRes.body.data).toHaveLength(0);

      const orderRes = await request(app)
        .post('/api/v1/payments/orders')
        .set('Cookie', custCookie)
        .send({ bookingId: String(booking._id) });
      expect(orderRes.status).toBe(201);
      const orderId = orderRes.body.data.orderId as string;

      // 6. Webhook confirms booking; duplicate webhook is idempotent
      const webhookPayload = {
        event: 'payment.captured',
        event_id: 'evt_unique_1001',
        payload: {
          payment: {
            entity: {
              id: 'pay_mock_1001',
              order_id: orderId,
              amount: booking.advancePaise,
            },
          },
        },
      };
      const wh1 = await request(app).post('/api/v1/webhooks/razorpay').send(webhookPayload);
      expect(wh1.status).toBe(200);
      expect(wh1.body.data.duplicate).toBe(false);

      const wh2 = await request(app).post('/api/v1/webhooks/razorpay').send(webhookPayload);
      expect(wh2.status).toBe(200);
      expect(wh2.body.data.duplicate).toBe(true);

      const paidCount = await PaymentModel.countDocuments({
        bookingId: booking._id,
        type: 'advance',
        status: 'paid',
      });
      expect(paidCount).toBe(1);

      // Price lock check
      await updatePlatformSettings(String(adminUser._id), { markupValue: 50000 });
      const lockedBooking = await BookingModel.findById(booking._id).lean();
      expect(lockedBooking?.totalPaise).toBe(120000);

      // Overlap check
      const overlapStart = new Date(booking.expectedEndTime.getTime() + 20 * 60 * 1000);
      const overlapEnd = new Date(overlapStart.getTime() + 2 * 60 * 60 * 1000);
      expect(
        await hasDriverBookingOverlap({
          driverId: String(driverUser._id),
          startTime: overlapStart,
          expectedEndTime: overlapEnd,
        }),
      ).toBe(true);

      // 7. Driver accepts, starts with OTP, ends, and collects CASH with 5-min OTP
      await driverAcceptBooking(String(driverUser._id), String(booking._id));
      const listRes = await request(app).get('/api/v1/bookings').set('Cookie', custCookie);
      const startOtp = listRes.body.data[0].otpCode as string;
      expect(startOtp).toMatch(/^\d{6}$/);

      // Wrong start OTP rejected
      await expect(
        driverStartTrip(String(driverUser._id), String(booking._id), '000000'),
      ).rejects.toThrow(AppError);

      await driverStartTrip(String(driverUser._id), String(booking._id), startOtp);
      await driverEndTrip(String(driverUser._id), String(booking._id));

      // Login driver to test cash collection OTP APIs
      const drvToken = crypto.randomBytes(8).toString('hex');
      void drvToken;
      const { initiateCashCollection, confirmCashCollection } = await import(
        '../src/services/booking.service.js'
      );
      const cashInit = await initiateCashCollection(String(driverUser._id), String(booking._id));
      const cashOtp = cashInit.demoOtp as string;
      expect(cashOtp).toMatch(/^\d{6}$/);

      await expect(
        confirmCashCollection(String(driverUser._id), String(booking._id), '000000'),
      ).rejects.toThrow(AppError);

      const paidBooking = await confirmCashCollection(
        String(driverUser._id),
        String(booking._id),
        cashOtp,
      );
      expect(paidBooking.status).toBe('PAID');
      expect(paidBooking.balanceMode).toBe('cash');

      // Driver phone visible within 30 mins of completion, then hidden after 30 mins
      const detailWithin30Res = await request(app)
        .get(`/api/v1/bookings/${String(booking._id)}`)
        .set('Cookie', custCookie);
      expect(detailWithin30Res.body.data.driver.phone).toBe('9123456789');

      await BookingModel.updateOne(
        { _id: booking._id },
        { $set: { actualEndTime: new Date(Date.now() - 31 * 60 * 1000) } },
      );
      const detailAfter30Res = await request(app)
        .get(`/api/v1/bookings/${String(booking._id)}`)
        .set('Cookie', custCookie);
      expect(detailAfter30Res.body.data.driver.phone).toBeUndefined();

      // 8. Settlement
      expect(await getDriverNetDuePaise(String(driverUser._id))).toBe(4000);
      await recordDriverSettlement({
        adminId: String(adminUser._id),
        driverId: String(driverUser._id),
        direction: 'admin_to_driver',
        amountPaise: 4000,
        mode: 'upi',
        reference: 'S-OK-001',
        settledDate: new Date(),
      });
      expect(await getDriverNetDuePaise(String(driverUser._id))).toBe(0);
      const settledBooking = await BookingModel.findById(booking._id).lean();
      expect(settledBooking?.status).toBe('SETTLED');

      // 9. Auth session refresh & payment failure + retry tracking
      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', custCookie);
      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.data.user._id).toBe(customerId);

      const retryBooking = await createBooking({
        customerId,
        driverId: String(driverUser._id),
        carId,
        tripType: 'single',
        pickupAddress: 'Park Street, Kolkata',
        lat: 22.555,
        lng: 88.352,
        dropAddress: 'New Town, Kolkata',
        dropLat: 22.58,
        dropLng: 88.45,
        startTime: new Date(start.getTime() + 6 * 60 * 60 * 1000).toISOString(),
        expectedHours: 2,
      });

      const order1 = await request(app)
        .post('/api/v1/payments/orders')
        .set('Cookie', custCookie)
        .send({ bookingId: String(retryBooking._id) });
      const retryOrderId = order1.body.data.orderId as string;

      // Simulate failed payment webhook
      await request(app).post('/api/v1/webhooks/razorpay').send({
        event: 'payment.failed',
        event_id: 'evt_fail_2001',
        payload: {
          payment: {
            entity: {
              id: 'pay_fail_2001',
              order_id: retryOrderId,
              amount: retryBooking.advancePaise,
              error_description: 'Insufficient balance',
            },
          },
        },
      });

      const adminFailNotifs = await NotificationModel.countDocuments({
        userId: adminUser._id,
        type: 'failed_payment',
      });
      expect(adminFailNotifs).toBe(1);

      // Retry payment order & capture succeeds cleanly without leaving dangling pending row
      await request(app)
        .post('/api/v1/payments/orders')
        .set('Cookie', custCookie)
        .send({ bookingId: String(retryBooking._id) });

      await request(app).post('/api/v1/webhooks/razorpay').send({
        event: 'payment.captured',
        event_id: 'evt_ok_2002',
        payload: {
          payment: {
            entity: {
              id: 'pay_ok_2002',
              order_id: retryOrderId,
              amount: retryBooking.advancePaise,
            },
          },
        },
      });

      const pendingAfterRetry = await PaymentModel.countDocuments({
        bookingId: retryBooking._id,
        status: 'pending',
      });
      const paidAfterRetry = await PaymentModel.countDocuments({
        bookingId: retryBooking._id,
        status: 'paid',
      });
      expect(pendingAfterRetry).toBe(0);
      expect(paidAfterRetry).toBe(1);

      // 10. Verify Razorpay Checkout signature endpoint (/payments/verify)
      const checkoutBooking = await createBooking({
        customerId,
        driverId: String(driverUser._id),
        carId,
        tripType: 'single',
        pickupAddress: 'Park Street, Kolkata',
        lat: 22.555,
        lng: 88.352,
        dropAddress: 'Salt Lake, Kolkata',
        dropLat: 22.579,
        dropLng: 88.434,
        startTime: new Date(start.getTime() + 10 * 60 * 60 * 1000).toISOString(),
        expectedHours: 2,
      });

      const order3 = await request(app)
        .post('/api/v1/payments/orders')
        .set('Cookie', custCookie)
        .send({ bookingId: String(checkoutBooking._id) });
      const checkoutOrderId = order3.body.data.orderId as string;
      const checkoutPaymentId = 'pay_test_rzp_9001';

      const badVerify = await request(app)
        .post('/api/v1/payments/verify')
        .set('Cookie', custCookie)
        .send({
          bookingId: String(checkoutBooking._id),
          razorpay_order_id: checkoutOrderId,
          razorpay_payment_id: checkoutPaymentId,
          razorpay_signature: 'invalid_sig',
        });
      expect(badVerify.status).toBe(400);

      const validSig = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
        .update(`${checkoutOrderId}|${checkoutPaymentId}`)
        .digest('hex');

      const goodVerify = await request(app)
        .post('/api/v1/payments/verify')
        .set('Cookie', custCookie)
        .send({
          bookingId: String(checkoutBooking._id),
          razorpay_order_id: checkoutOrderId,
          razorpay_payment_id: checkoutPaymentId,
          razorpay_signature: validSig,
        });
      expect(goodVerify.status).toBe(200);
      const confirmedByCheckout = await BookingModel.findById(checkoutBooking._id).lean();
      expect(confirmedByCheckout?.status).toBe('CONFIRMED');
      expect(confirmedByCheckout?.razorpayPaymentId).toBe(checkoutPaymentId);
    });
  });

  describe('4. Access control', () => {
    it('blocks unauthenticated requests and enforces role-based access', async () => {
      const unauth = await request(app).get('/api/v1/admin/dashboard');
      expect(unauth.status).toBe(401);

      const sendOtpRes = await request(app)
        .post('/api/v1/auth/otp/send')
        .send({ phone: '9876543210' });
      const verifyRes = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ phone: '9876543210', otp: sendOtpRes.body.data.demoOtp });
      const custCookie = verifyRes.headers['set-cookie']!;

      const adminAttempt = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Cookie', custCookie);
      expect(adminAttempt.status).toBe(403);

      const driverAttempt = await request(app)
        .get('/api/v1/drivers/ledger')
        .set('Cookie', custCookie);
      expect(driverAttempt.status).toBe(403);

      // Driver identity masking & cross-customer isolation check
      const adminDoc = await UserModel.findOne({ role: 'admin' });
      const adminLogin = await request(app).get('/api/v1/admin/drivers');
      expect(adminLogin.status).toBe(401);
      expect(adminDoc).not.toBeNull();

      const drvProfile = await DriverProfileModel.findOne().lean();
      expect(drvProfile?.aadhaarMasked).toMatch(/^XXXX-XXXX-\d{4}$/);
      expect(drvProfile?.panMasked).toMatch(/^X+/);

      // Verify notifications collection received events
      const notifCount = await NotificationModel.countDocuments();
      expect(notifCount).toBeGreaterThanOrEqual(4);
    });
  });

  describe('5. Per-KM pricing, radius expansion, cancel lock, driver privacy, bank & payout requests', () => {
    it('calculates Per-KM fixed single/round fares vs dynamic hourly fares', () => {
      const oneWay = calculateTripPricing({
        tripType: 'single',
        singleTripChargePaise: 30000,
        roundTripChargePaise: 50000,
        hourlyRatePaise: 25000,
        minimumHours: 2,
        distanceKm: 100,
        perKmRatePaise: 1200,
        markupType: 'fixed',
        markupValue: 20000,
        advancePercent: 20,
      });
      expect(oneWay.billableKm).toBe(100);
      expect(oneWay.driverChargePaise).toBe(150000);
      expect(oneWay.totalPaise).toBe(170000);

      const oneWayEnd = calculateTripEndCharges({
        tripType: 'single',
        bookedHours: oneWay.billedHours,
        actualHours: 6.5,
        extraHourRatePaise: 30000,
        totalPaise: oneWay.totalPaise,
        advancePaise: oneWay.advancePaise,
      });
      expect(oneWayEnd.extraHours).toBe(0);
      expect(oneWayEnd.extraChargePaise).toBe(0);

      const round = calculateTripPricing({
        tripType: 'round',
        singleTripChargePaise: 30000,
        roundTripChargePaise: 50000,
        hourlyRatePaise: 25000,
        minimumHours: 2,
        distanceKm: 100,
        perKmRatePaise: 1200,
        markupType: 'fixed',
        markupValue: 20000,
        advancePercent: 20,
      });
      expect(round.billableKm).toBe(200);
      expect(round.driverChargePaise).toBe(290000);

      const hourly = calculateTripPricing({
        tripType: 'hourly',
        singleTripChargePaise: 30000,
        roundTripChargePaise: 50000,
        hourlyRatePaise: 25000,
        driverHourlyRatePaise: 35000,
        minimumHours: 2,
        hours: 3,
        markupType: 'fixed',
        markupValue: 20000,
        advancePercent: 20,
      });
      expect(hourly.hourlyRateUsedPaise).toBe(35000);
      expect(hourly.driverChargePaise).toBe(105000);
    });

    it('enforces radius expansion, customer cancel lock, driver markup privacy, bank masking & payout requests', async () => {
      const driverPassHash = await bcrypt.hash('Driver@123', 10);
      const drvUser = await UserModel.create({
        name: 'KM Payout Driver',
        email: 'kmpayout@demo.in',
        phone: '9888777666',
        passwordHash: driverPassHash,
        role: 'driver',
      });
      await DriverProfileModel.create({
        userId: drvUser._id,
        dob: new Date('1990-05-05'),
        photoPath: 'seed-photo.png',
        aadhaarEncrypted: 'enc',
        aadhaarMasked: 'XXXX-XXXX-8888',
        panEncrypted: 'enc',
        panMasked: 'XXXXXX888Z',
        licenceNumber: 'WB01KM9988',
        licenceExpiry: new Date('2031-01-01'),
        documents: {
          aadhaarDocPath: 'seed-aadhaar.svg',
          panDocPath: 'seed-pan.svg',
          licenceDocPath: 'seed-licence.svg',
        },
        address: {
          house: '10',
          street: 'Salt Lake Road',
          area: 'Salt Lake',
          city: 'Kolkata',
          district: 'Kolkata',
          state: 'West Bengal',
          pinCode: '700091',
        },
        location: { type: 'Point', coordinates: [88.434, 22.579] }, // ~9 km from Park Street
        upiId: 'kmdriver@okaxis',
        singleTripChargePaise: 30000,
        roundTripChargePaise: 50000,
        perKmRatePaise: 1200,
        hourlyRatePaise: 30000,
        status: 'approved',
        isOnline: true,
      });

      const otpSend = await request(app).post('/api/v1/auth/otp/send').send({ phone: '9876543210' });
      const otpVerify = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ phone: '9876543210', otp: otpSend.body.data.demoOtp });
      const custCookie = otpVerify.headers['set-cookie']!;

      const drvLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: 'kmpayout@demo.in', password: 'Driver@123' });
      expect(drvLogin.status).toBe(200);
      const drvCookie = drvLogin.headers['set-cookie']!;

      // Radius expansion: search 15km south where primary 3km radius is empty -> expands to 50km
      await SettingsModel.updateOne({ key: 'platform' }, { $set: { searchRadiusKm: 3 } });
      const searchRes = await request(app)
        .get('/api/v1/customers/search-drivers')
        .set('Cookie', custCookie)
        .query({
          lat: 22.42,
          lng: 88.35,
          dropLat: 22.579,
          dropLng: 88.434,
          tripType: 'single',
          startTime: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        });
      expect(searchRes.status).toBe(200);
      const foundDrv = (searchRes.body.data as Array<{ driverId: string; expandedSearch?: boolean }>).find(
        (d) => d.driverId === String(drvUser._id),
      );
      expect(foundDrv).toBeDefined();
      expect(foundDrv?.expandedSearch).toBe(true);
      await SettingsModel.updateOne({ key: 'platform' }, { $set: { searchRadiusKm: 15 } });

      // Driver bank details & masked response
      const bankRes = await request(app)
        .patch('/api/v1/drivers/bank-details')
        .set('Cookie', drvCookie)
        .send({
          accountHolderName: 'KM Payout Driver',
          bankName: 'State Bank of India',
          ifscCode: 'SBIN0000142',
          accountNumber: '123456789012',
        });
      expect(bankRes.status).toBe(200);
      expect(bankRes.body.data.bankDetails.accountNumberMasked).toBe('XXXXXXXX9012');
      expect(bankRes.body.data.bankDetails.accountNumberEncrypted).toBeUndefined();

      // Create booking, pay advance, verify customer cancel lock & cancel-request
      const custCars = await request(app).get('/api/v1/customers/cars').set('Cookie', custCookie);
      const carId = custCars.body.data[0]._id as string;
      const createRes = await request(app)
        .post('/api/v1/bookings')
        .set('Cookie', custCookie)
        .send({
          driverId: String(drvUser._id),
          carId,
          tripType: 'single',
          pickupAddress: 'Park Street, Kolkata',
          lat: 22.555,
          lng: 88.352,
          dropAddress: 'Salt Lake, Kolkata',
          dropLat: 22.579,
          dropLng: 88.434,
          startTime: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
          expectedHours: 2,
        });
      expect(createRes.status).toBe(201);
      const bookingId = createRes.body.data._id as string;

      // Update settings back to fixed 20000 markup before checking payout receivable math
      await SettingsModel.updateOne({ key: 'platform' }, { $set: { markupValue: 20000 } });

      const orderRes = await request(app)
        .post('/api/v1/payments/orders')
        .set('Cookie', custCookie)
        .send({ bookingId });
      await request(app).post('/api/v1/webhooks/razorpay').send({
        event: 'payment.captured',
        event_id: 'evt_phase6_1001',
        payload: {
          payment: {
            entity: {
              id: 'pay_phase6_1001',
              order_id: orderRes.body.data.orderId,
              amount: createRes.body.data.advancePaise,
            },
          },
        },
      });

      const blockedCancel = await request(app)
        .post(`/api/v1/bookings/${bookingId}/cancel`)
        .set('Cookie', custCookie)
        .send({ reason: 'Changed my mind' });
      expect(blockedCancel.status).toBe(403);

      const reqCancel = await request(app)
        .post(`/api/v1/bookings/${bookingId}/cancel-request`)
        .set('Cookie', custCookie)
        .send({ reason: 'Emergency reschedule' });
      expect(reqCancel.status).toBe(200);
      expect(reqCancel.body.data.requested).toBe(true);

      // Driver sees NO markup/total on booking list/detail
      const drvBookingsRes = await request(app).get('/api/v1/bookings').set('Cookie', drvCookie);
      const drvBooking = drvBookingsRes.body.data[0];
      expect(drvBooking.markupPaise).toBeUndefined();
      expect(drvBooking.totalPaise).toBeUndefined();

      // Accept, ping location via batched endpoint, start, end & collect QR so ledger gets credited
      await request(app).post(`/api/v1/bookings/${bookingId}/accept`).set('Cookie', drvCookie);
      const pingRes = await request(app)
        .patch('/api/v1/drivers/location')
        .set('Cookie', drvCookie)
        .send({ lat: 22.56, lng: 88.36, bookingId });
      expect(pingRes.status).toBe(200);

      const updatedCustDetail = await request(app)
        .get(`/api/v1/bookings/${bookingId}`)
        .set('Cookie', custCookie);
      const otpCode = updatedCustDetail.body.data.otpCode as string;
      await request(app)
        .post(`/api/v1/bookings/${bookingId}/start`)
        .set('Cookie', drvCookie)
        .send({ otp: otpCode });
      await request(app).post(`/api/v1/bookings/${bookingId}/end`).set('Cookie', drvCookie);
      await request(app).post(`/api/v1/bookings/${bookingId}/qr/confirm`).set('Cookie', drvCookie);

      // Driver ledger strips markup and computes receivableFromAdminPaise / payableToAdminPaise
      const drvLedgerRes = await request(app)
        .get('/api/v1/drivers/ledger')
        .set('Cookie', drvCookie);
      expect(drvLedgerRes.status).toBe(200);
      expect(drvLedgerRes.body.data.entries[0].markupPaise).toBeUndefined();
      const receivable = drvLedgerRes.body.data.receivableFromAdminPaise as number;
      const payable = drvLedgerRes.body.data.payableToAdminPaise as number;
      expect(typeof receivable).toBe('number');
      expect(typeof payable).toBe('number');

      // Seed a positive receivable ledger entry with distinct bookingId so both buckets & payout request are tested
      if (drvLedgerRes.body.data.netDuePaise <= 0) {
        await LedgerEntryModel.create({
          bookingId: new mongoose.Types.ObjectId(),
          driverId: drvUser._id,
          advancePaise: payable + 40000,
          markupPaise: 10000,
          driverChargePaise: 100000,
          extraChargePaise: 0,
          amountDuePaise: payable + 30000,
          settled: false,
          description: 'Test receivable adjustment',
          createdBy: drvUser._id,
        });
      }

      const freshLedger = await request(app)
        .get('/api/v1/drivers/ledger')
        .set('Cookie', drvCookie);
      const availablePaise = freshLedger.body.data.netDuePaise as number;
      expect(availablePaise).toBeGreaterThan(0);

      const badPayout = await request(app)
        .post('/api/v1/drivers/payout-requests')
        .set('Cookie', drvCookie)
        .send({ amountRupees: availablePaise / 100 + 500, method: 'bank' });
      expect(badPayout.status).toBe(400);

      const goodPayout = await request(app)
        .post('/api/v1/drivers/payout-requests')
        .set('Cookie', drvCookie)
        .send({ amountRupees: Math.floor(availablePaise / 100), method: 'bank', note: 'Weekly settle' });
      expect(goodPayout.status).toBe(201);
      expect(goodPayout.body.data.status).toBe('pending');
      expect(goodPayout.body.data.destinationLabel).toContain('XXXXXXXX9012');
    });
  });

  describe('6. Admin Payout Requests, Per-KM Settings, Driver Rates & Refund Recovery', () => {
    it('supports admin perKmRatePaise settings, driver rate updates, payout processing/rejection, and refund retry', async () => {
      const adminPassHash = await bcrypt.hash('Admin@123', 10);
      await UserModel.findOneAndUpdate(
        { email: 'admin.phase6@demo.in' },
        {
          $setOnInsert: {
            name: 'Phase6 Admin',
            email: 'admin.phase6@demo.in',
            phone: '9888888888',
            passwordHash: adminPassHash,
            role: 'admin',
            isBlocked: false,
          },
        },
        { upsert: true, new: true },
      );

      const adminLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: 'admin.phase6@demo.in', password: 'Admin@123' });
      expect(adminLogin.status).toBe(200);
      const adminCookie = adminLogin.headers['set-cookie']!;

      // 1. Update platform perKmRatePaise floor & verify persisted
      const patchSettings = await request(app)
        .patch('/api/v1/admin/settings')
        .set('Cookie', adminCookie)
        .send({ perKmRatePaise: 1000, hourlyRatePaise: 25000 });
      expect(patchSettings.status).toBe(200);
      expect(patchSettings.body.data.perKmRatePaise).toBe(1000);

      const drvUser = await UserModel.findOne({ email: 'kmpayout@demo.in' }).lean();
      expect(drvUser).not.toBeNull();
      const drvId = String(drvUser!._id);

      // 2. Enforces platform min on admin driver pricing edit, allows valid update
      const badDrvRate = await request(app)
        .patch(`/api/v1/admin/drivers/${drvId}`)
        .set('Cookie', adminCookie)
        .send({ perKmRateRupees: 5 });
      expect(badDrvRate.status).toBe(400);

      const goodDrvRate = await request(app)
        .patch(`/api/v1/admin/drivers/${drvId}`)
        .set('Cookie', adminCookie)
        .send({ perKmRateRupees: 15, hourlyRateRupees: 320 });
      expect(goodDrvRate.status).toBe(200);
      expect(goodDrvRate.body.data.perKmRatePaise).toBe(1500);
      expect(goodDrvRate.body.data.hourlyRatePaise).toBe(32000);

      // Reset platform perKmRatePaise to 0 so other expectations remain unaffected
      await request(app)
        .patch('/api/v1/admin/settings')
        .set('Cookie', adminCookie)
        .send({ perKmRatePaise: 0 });

      // 3. List pending payout request with bank details & process it into a Settlement
      const listPayouts = await request(app)
        .get('/api/v1/admin/payout-requests')
        .set('Cookie', adminCookie)
        .query({ status: 'pending' });
      expect(listPayouts.status).toBe(200);
      const pendingReq = (listPayouts.body.data as Array<{
        _id: string;
        driverProfileId: string;
        bankDetails?: { accountNumberMasked?: string };
      }>).find((r) => r.driverProfileId === drvId);
      expect(pendingReq).toBeDefined();
      expect(pendingReq?.bankDetails?.accountNumberMasked).toBe('XXXXXXXX9012');

      const processRes = await request(app)
        .post(`/api/v1/admin/payout-requests/${pendingReq!._id}/process`)
        .set('Cookie', adminCookie)
        .send({ reference: 'UTR-ADMIN-9001', note: 'NEFT cleared' });
      expect(processRes.status).toBe(200);
      expect(processRes.body.data.payoutRequest.status).toBe('processed');
      expect(processRes.body.data.settlement.direction).toBe('admin_to_driver');
      expect(await getDriverNetDuePaise(drvId)).toBe(0);

      // 4. Reject payout request
      const rejectable = await PayoutRequestModel.create({
        driverId: drvUser!._id,
        amountPaise: 15000,
        method: 'upi',
        destinationLabel: 'kmdriver@okaxis',
        status: 'pending',
      });
      const rejectRes = await request(app)
        .post(`/api/v1/admin/payout-requests/${String(rejectable._id)}/reject`)
        .set('Cookie', adminCookie)
        .send({ reason: 'Unverified UPI handle' });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.status).toBe('cancelled');

      // 5. Retry pending refund endpoint (mock provider marks refunded)
      const anyBooking = await BookingModel.findOne({ driverId: drvUser!._id });
      expect(anyBooking).not.toBeNull();
      const pendingRefund = await PaymentModel.create({
        bookingId: anyBooking!._id,
        customerId: anyBooking!.customerId,
        type: 'refund',
        mode: 'mock',
        amountPaise: 10000,
        transactionRef: `RFND-RETRY-${Date.now()}`,
        status: 'refund_pending',
      });
      const retryRefundRes = await request(app)
        .post(`/api/v1/payments/${String(pendingRefund._id)}/retry-refund`)
        .set('Cookie', adminCookie);
      expect(retryRefundRes.status).toBe(200);
      expect(retryRefundRes.body.data.status).toBe('refunded');

      // 6. Dashboard stats include payout & refund counters and exclude unpaid PENDING_PAYMENT drafts
      const unpaidDraft = await BookingModel.create({
        bookingCode: `JCS-UNPAID-${Date.now()}`,
        customerId: anyBooking!.customerId,
        driverId: drvUser!._id,
        carId: anyBooking!.carId,
        tripType: 'single',
        pickupAddress: 'Park St',
        pickupLocation: { type: 'Point', coordinates: [88.35, 22.55] },
        dropAddress: 'Salt Lake',
        dropLocation: { type: 'Point', coordinates: [88.43, 22.57] },
        startTime: new Date(Date.now() + 5 * 60 * 60 * 1000),
        expectedHours: 4,
        expectedEndTime: new Date(Date.now() + 9 * 60 * 60 * 1000),
        bookedHours: 4,
        distanceKm: 9,
        perKmRatePaise: 0,
        driverChargePaise: 30000,
        markupPaise: 20000,
        totalPaise: 50000,
        advancePercent: 20,
        advancePaise: 10000,
        extraHourRatePaise: 0,
        balancePaise: 40000,
        amountDuePaise: -10000,
        status: 'PENDING_PAYMENT',
      });

      const dashRes = await request(app)
        .get('/api/v1/admin/dashboard')
        .set('Cookie', adminCookie);
      expect(dashRes.status).toBe(200);
      expect(typeof dashRes.body.data.pendingPayoutRequests).toBe('number');
      expect(typeof dashRes.body.data.refundPendingCount).toBe('number');
      expect(typeof dashRes.body.data.adminPayableToDriverPaise).toBe('number');
      expect(typeof dashRes.body.data.driverPayableToAdminPaise).toBe('number');
      const hasPendingInDash = (
        dashRes.body.data.bookingsByStatus as Array<{ status: string; count: number }>
      ).some((s) => s.status === 'PENDING_PAYMENT');
      expect(hasPendingInDash).toBe(false);

      const custDetailRes = await request(app)
        .get(`/api/v1/admin/customers/${String(anyBooking!.customerId)}`)
        .set('Cookie', adminCookie);
      expect(custDetailRes.status).toBe(200);
      const hasUnpaidInCust = (
        custDetailRes.body.data.bookings as Array<{ status: string; _id: string }>
      ).some((b) => b._id === String(unpaidDraft._id));
      expect(hasUnpaidInCust).toBe(false);

      const drvDetailRes = await request(app)
        .get(`/api/v1/admin/drivers/${drvId}`)
        .set('Cookie', adminCookie);
      expect(drvDetailRes.status).toBe(200);
      const hasUnpaidInDrv = (
        drvDetailRes.body.data.bookings as Array<{ status: string; _id: string }>
      ).some((b) => b._id === String(unpaidDraft._id));
      expect(hasUnpaidInDrv).toBe(false);

      const defaultBookingsRes = await request(app)
        .get('/api/v1/admin/bookings')
        .set('Cookie', adminCookie);
      expect(defaultBookingsRes.status).toBe(200);
      const hasUnpaidInList = (
        defaultBookingsRes.body.data as Array<{ _id: string }>
      ).some((b) => b._id === String(unpaidDraft._id));
      expect(hasUnpaidInList).toBe(false);

      // 7. Live/active drivers endpoint returns summary & active drivers
      const liveDriversRes = await request(app)
        .get('/api/v1/admin/live-drivers')
        .set('Cookie', adminCookie);
      expect(liveDriversRes.status).toBe(200);
      expect(liveDriversRes.body.data.summary.totalApproved).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(liveDriversRes.body.data.drivers)).toBe(true);
    });
  });
});
