import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { ENV } from '../src/config/env.js';
import type { BookingStatus } from '../src/constants/enums.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { BookingModel } from '../src/models/booking.model.js';
import { CarModel } from '../src/models/car.model.js';
import { DriverProfileModel } from '../src/models/driver-profile.model.js';
import { LedgerEntryModel } from '../src/models/ledger-entry.model.js';
import { NotificationModel } from '../src/models/notification.model.js';
import { PaymentModel } from '../src/models/payment.model.js';
import { SettingsModel } from '../src/models/settings.model.js';
import { SettlementModel } from '../src/models/settlement.model.js';
import { UserModel } from '../src/models/user.model.js';
import { getPlatformSettings } from '../src/services/settings.service.js';

function getTestMongoUri(): string {
  if (ENV.MONGODB_URI.startsWith('mongodb+srv://')) {
    return ENV.MONGODB_URI.replace(/\/[^/?]+(\?|$)/, '/jana_car_service_test$1');
  }
  return ENV.MONGODB_URI.replace(/\/[^/?]+(\?|$)/, '/jana_car_service_test$1');
}

describe('Admin Booking Management API (/api/v1/admin/bookings/:bookingId)', () => {
  const app = createApp();
  let adminToken = '';
  let customerToken = '';
  let adminId = '';
  let customerId = '';
  let driverId = '';
  let carId = '';
  let bookingCounter = 100;

  async function seedBooking(status: BookingStatus, withPaidAdvance = true) {
    bookingCounter += 1;
    const booking = await BookingModel.create({
      bookingCode: `JCS-ADM-${bookingCounter}`,
      customerId,
      driverId,
      carId,
      tripType: 'single',
      pickupAddress: 'Park Street, Kolkata',
      pickupLocation: { type: 'Point', coordinates: [88.352, 22.555] },
      dropAddress: 'Salt Lake Sector V, Kolkata',
      dropLocation: { type: 'Point', coordinates: [88.434, 22.579] },
      startTime: new Date(Date.now() + 2 * 60 * 60 * 1000),
      actualStartTime:
        status === 'STARTED' || status === 'ENDED' ? new Date(Date.now() - 60 * 60 * 1000) : undefined,
      expectedHours: 2,
      expectedEndTime: new Date(Date.now() + 4 * 60 * 60 * 1000),
      bookedHours: 2,
      driverChargePaise: 100000,
      markupPaise: 20000,
      totalPaise: 120000,
      advancePercent: 20,
      advancePaise: 24000,
      extraHourRatePaise: 10000,
      extraHours: 0,
      extraChargePaise: 0,
      balancePaise: 96000,
      amountDuePaise: 4000,
      status,
    });

    if (withPaidAdvance) {
      await PaymentModel.create({
        bookingId: booking._id,
        customerId,
        type: 'advance',
        mode: 'mock',
        amountPaise: 24000,
        providerOrderId: `order_test_${bookingCounter}`,
        providerPaymentId: `pay_test_${bookingCounter}`,
        transactionRef: `order_test_${bookingCounter}`,
        status: 'paid',
        verifiedAt: new Date(),
      });
    }

    return booking;
  }

  beforeAll(async () => {
    await connectDatabase(getTestMongoUri());
    await Promise.all([
      UserModel.init(),
      DriverProfileModel.init(),
      CarModel.init(),
      BookingModel.init(),
      PaymentModel.init(),
      LedgerEntryModel.init(),
      SettlementModel.init(),
      SettingsModel.init(),
      AuditLogModel.init(),
      NotificationModel.init(),
    ]);
    await Promise.all([
      UserModel.deleteMany({}),
      DriverProfileModel.deleteMany({}),
      CarModel.deleteMany({}),
      BookingModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      LedgerEntryModel.deleteMany({}),
      SettlementModel.deleteMany({}),
      SettingsModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
      NotificationModel.deleteMany({}),
    ]);
    await getPlatformSettings();

    const [adminUser, customerUser, driverUser] = await Promise.all([
      UserModel.create({
        name: 'Test Admin',
        email: 'admintest@janacar.demo',
        phone: '9900000001',
        passwordHash: 'hash',
        role: 'admin',
      }),
      UserModel.create({
        name: 'Test Customer',
        email: 'custtest@janacar.demo',
        phone: '9900000002',
        passwordHash: 'hash',
        role: 'customer',
      }),
      UserModel.create({
        name: 'Test Driver',
        email: 'drvtest@janacar.demo',
        phone: '9900000003',
        passwordHash: 'hash',
        role: 'driver',
      }),
    ]);

    adminId = String(adminUser._id);
    customerId = String(customerUser._id);
    driverId = String(driverUser._id);

    adminToken = jwt.sign({ userId: adminId, role: 'admin' }, ENV.JWT_SECRET);
    customerToken = jwt.sign({ userId: customerId, role: 'customer' }, ENV.JWT_SECRET);

    await DriverProfileModel.create({
      userId: driverUser._id,
      dob: new Date('1990-01-01'),
      photoPath: 'seed-photo.png',
      aadhaarEncrypted: 'enc',
      aadhaarMasked: 'XXXX-XXXX-0001',
      panEncrypted: 'enc',
      panMasked: 'XXXXXX0001',
      licenceNumber: 'WB01TEST9999',
      licenceExpiry: new Date('2030-01-01'),
      documents: {
        aadhaarDocPath: 'seed-aadhaar.svg',
        panDocPath: 'seed-pan.svg',
        licenceDocPath: 'seed-licence.svg',
      },
      address: {
        house: '1A',
        street: 'Park St',
        area: 'Park Street',
        city: 'Kolkata',
        district: 'Kolkata',
        state: 'WB',
        pinCode: '700016',
      },
      location: { type: 'Point', coordinates: [88.352, 22.555] },
      upiId: 'driver@okaxis',
      singleTripChargePaise: 100000,
      roundTripChargePaise: 180000,
      status: 'approved',
      isOnline: true,
    });

    const car = await CarModel.create({
      customerId: customerUser._id,
      make: 'Maruti',
      modelName: 'Swift',
      registrationNumber: 'WB02AB1111',
      fuel: 'petrol',
      transmission: 'manual',
    });
    carId = String(car._id);
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('rejects unauthenticated and non-admin requests', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();

    const unauth = await request(app).get(`/api/v1/admin/bookings/${fakeId}`);
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .get(`/api/v1/admin/bookings/${fakeId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(forbidden.status).toBe(403);
  });

  it('GET /api/v1/admin/bookings/:bookingId returns complete booking details and 404 when missing', async () => {
    const booking = await seedBooking('CONFIRMED', true);

    const res = await request(app)
      .get(`/api/v1/admin/bookings/${String(booking._id)}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.bookingCode).toBe(booking.bookingCode);
    expect(res.body.data.payments).toHaveLength(1);
    expect(res.body.data.driverProfile).toBeTruthy();
    expect(Array.isArray(res.body.data.auditLogs)).toBe(true);

    const missing = await request(app)
      .get(`/api/v1/admin/bookings/${new mongoose.Types.ObjectId().toString()}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(missing.status).toBe(404);
  });

  it('POST /api/v1/admin/bookings/:bookingId/cancel refunds paid advance and writes audit log', async () => {
    const booking = await seedBooking('CONFIRMED', true);

    const res = await request(app)
      .post(`/api/v1/admin/bookings/${String(booking._id)}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Driver unavailable due to personal emergency' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('REFUNDED');
    expect(res.body.data.cancelledBy).toBe('admin');
    expect(res.body.data.refundAmountPaise).toBe(24000);

    const audit = await AuditLogModel.findOne({
      action: 'ADMIN_CANCEL_BOOKING',
      targetId: String(booking._id),
    }).lean();
    expect(audit).toBeTruthy();
  });

  it('PATCH /api/v1/admin/bookings/:bookingId/status permits valid lifecycle updates and rejects disallowed jumps', async () => {
    const pendingBooking = await seedBooking('PENDING_PAYMENT', false);
    const disallowed = await request(app)
      .patch(`/api/v1/admin/bookings/${String(pendingBooking._id)}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED', reason: 'Manual override attempt' });
    expect(disallowed.status).toBe(400);
    expect(disallowed.body.error.code).toBe('ADMIN_STATUS_NOT_PERMITTED');

    const startedBooking = await seedBooking('STARTED', true);

    const endRes = await request(app)
      .patch(`/api/v1/admin/bookings/${String(startedBooking._id)}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ENDED', reason: 'Force-closing stuck trip' });
    expect(endRes.status).toBe(200);
    expect(endRes.body.data.status).toBe('ENDED');

    const paidRes = await request(app)
      .patch(`/api/v1/admin/bookings/${String(startedBooking._id)}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PAID', balanceMode: 'qr', reason: 'Admin verified UPI balance' });
    expect(paidRes.status).toBe(200);
    expect(paidRes.body.data.status).toBe('PAID');

    const unsettledAttempt = await request(app)
      .patch(`/api/v1/admin/bookings/${String(startedBooking._id)}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SETTLED' });
    expect(unsettledAttempt.status).toBe(400);
    expect(unsettledAttempt.body.error.code).toBe('LEDGER_NOT_SETTLED');

    const payRes = await request(app)
      .get(`/api/v1/admin/bookings/${String(startedBooking._id)}/payments`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.summary.advancePaidPaise).toBe(24000);
    expect(payRes.body.data.summary.balancePaidPaise).toBe(startedBooking.balancePaise);
    expect(payRes.body.data.payments).toHaveLength(2);

    const ledgerRes = await request(app)
      .get(`/api/v1/admin/bookings/${String(startedBooking._id)}/ledger`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ledgerRes.status).toBe(200);
    expect(ledgerRes.body.data.financials.totalPaise).toBe(120000);
    expect(ledgerRes.body.data.ledgerEntry).toBeTruthy();
    expect(ledgerRes.body.data.ledgerEntry.settled).toBe(false);
    expect(ledgerRes.body.data.settlement).toBeNull();

    const settleRes = await request(app)
      .post('/api/v1/admin/settlements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        driverId,
        direction: 'admin_to_driver',
        amountRupees: 40,
        mode: 'upi',
        reference: 'UPI-TEST-1001',
        settledDate: '2026-12-30',
      });
    expect(settleRes.status).toBe(201);

    // Record a second PAID booking whose ledger is already marked settled so admin status patch can mark it SETTLED
    const manualSettleBooking = await seedBooking('ENDED', true);
    await request(app)
      .patch(`/api/v1/admin/bookings/${String(manualSettleBooking._id)}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PAID', balanceMode: 'qr', reason: 'Admin verified UPI balance' });
    await LedgerEntryModel.updateOne(
      { bookingId: manualSettleBooking._id },
      { $set: { settled: true, settlementId: settleRes.body.data._id } },
    );

    const markSettled = await request(app)
      .patch(`/api/v1/admin/bookings/${String(manualSettleBooking._id)}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'SETTLED' });
    expect(markSettled.status).toBe(200);
    expect(markSettled.body.data.status).toBe('SETTLED');

    const settledLedgerRes = await request(app)
      .get(`/api/v1/admin/bookings/${String(startedBooking._id)}/ledger`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(settledLedgerRes.status).toBe(200);
    expect(settledLedgerRes.body.data.ledgerEntry.settled).toBe(true);
    expect(settledLedgerRes.body.data.settlement.reference).toBe('UPI-TEST-1001');
  });
});
