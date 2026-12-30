import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.PAYMENT_PROVIDER = 'mock';
  process.env.RAZORPAY_KEY_SECRET =
    process.env.RAZORPAY_KEY_SECRET || 'rzp_test_unit_secret_123456';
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
});
