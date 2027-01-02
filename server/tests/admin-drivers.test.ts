import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { ENV } from '../src/config/env.js';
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
  return ENV.MONGODB_URI.replace(/\/[^/?]+(\?|$)/, '/jana_car_service_driver_test$1');
}

describe('Admin Driver Management API (/api/v1/admin/drivers/:driverId)', () => {
  const app = createApp();
  let adminToken = '';
  let customerToken = '';
  let adminId = '';
  let customerId = '';
  let driverId = '';
  let carId = '';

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
        name: 'Driver Admin',
        email: 'drvadmin@janacar.demo',
        phone: '9910000001',
        passwordHash: 'hash',
        role: 'admin',
      }),
      UserModel.create({
        name: 'Driver Test Customer',
        email: 'drvcust@janacar.demo',
        phone: '9910000002',
        passwordHash: 'hash',
        role: 'customer',
      }),
      UserModel.create({
        name: 'Target Test Driver',
        email: 'targetdrv@janacar.demo',
        phone: '9910000003',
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
      dob: new Date('1991-03-20'),
      photoPath: 'seed-photo.png',
      aadhaarEncrypted: 'enc',
      aadhaarMasked: 'XXXX-XXXX-2222',
      panEncrypted: 'enc',
      panMasked: 'XXXXXX2222',
      licenceNumber: 'WB01DRV2222',
      licenceExpiry: new Date('2031-12-31'),
      documents: {
        aadhaarDocPath: 'seed-aadhaar.svg',
        panDocPath: 'seed-pan.svg',
        licenceDocPath: 'seed-licence.svg',
      },
      address: {
        house: '22B',
        street: 'Camac St',
        area: 'Park Street',
        city: 'Kolkata',
        district: 'Kolkata',
        state: 'WB',
        pinCode: '700016',
      },
      location: { type: 'Point', coordinates: [88.352, 22.555] },
      upiId: 'target@okaxis',
      singleTripChargePaise: 100000,
      roundTripChargePaise: 180000,
      status: 'pending',
      isOnline: false,
      ratingAvg: 4.8,
      ratingCount: 3,
    });

    const car = await CarModel.create({
      customerId: customerUser._id,
      make: 'Hyundai',
      modelName: 'i20',
      registrationNumber: 'WB02CD2222',
      fuel: 'petrol',
      transmission: 'automatic',
    });
    carId = String(car._id);

    const paidBooking = await BookingModel.create({
      bookingCode: 'JCS-DRV-101',
      customerId,
      driverId,
      carId,
      tripType: 'single',
      pickupAddress: 'Park Street, Kolkata',
      pickupLocation: { type: 'Point', coordinates: [88.352, 22.555] },
      dropAddress: 'New Town, Kolkata',
      dropLocation: { type: 'Point', coordinates: [88.475, 22.586] },
      startTime: new Date('2026-12-20T10:00:00.000Z'),
      actualEndTime: new Date('2026-12-20T12:00:00.000Z'),
      expectedHours: 2,
      expectedEndTime: new Date('2026-12-20T12:00:00.000Z'),
      bookedHours: 2,
      driverChargePaise: 100000,
      markupPaise: 20000,
      totalPaise: 120000,
      advancePercent: 20,
      advancePaise: 24000,
      extraHourRatePaise: 10000,
      extraHours: 1,
      extraChargePaise: 10000,
      balancePaise: 106000,
      amountDuePaise: 4000,
      balanceMode: 'qr',
      status: 'SETTLED',
    });

    const cancelledBooking = await BookingModel.create({
      bookingCode: 'JCS-DRV-102',
      customerId,
      driverId,
      carId,
      tripType: 'hourly',
      pickupAddress: 'Ballygunge, Kolkata',
      pickupLocation: { type: 'Point', coordinates: [88.365, 22.528] },
      dropAddress: 'Tollygunge, Kolkata',
      dropLocation: { type: 'Point', coordinates: [88.345, 22.498] },
      startTime: new Date('2026-12-22T10:00:00.000Z'),
      expectedHours: 2,
      expectedEndTime: new Date('2026-12-22T12:00:00.000Z'),
      bookedHours: 2,
      driverChargePaise: 50000,
      markupPaise: 10000,
      totalPaise: 60000,
      advancePercent: 20,
      advancePaise: 12000,
      extraHourRatePaise: 10000,
      extraHours: 0,
      extraChargePaise: 0,
      balancePaise: 48000,
      amountDuePaise: 2000,
      refundAmountPaise: 12000,
      status: 'REFUNDED',
    });

    await PaymentModel.create([
      {
        bookingId: paidBooking._id,
        customerId,
        type: 'advance',
        mode: 'mock',
        amountPaise: 24000,
        transactionRef: 'ADV-DRV-101',
        status: 'paid',
      },
      {
        bookingId: paidBooking._id,
        customerId,
        type: 'balance',
        mode: 'upi_qr',
        amountPaise: 106000,
        transactionRef: 'BAL-DRV-101',
        status: 'paid',
      },
      {
        bookingId: cancelledBooking._id,
        customerId,
        type: 'advance',
        mode: 'mock',
        amountPaise: 12000,
        transactionRef: 'ADV-DRV-102',
        status: 'paid',
      },
      {
        bookingId: cancelledBooking._id,
        customerId,
        type: 'refund',
        mode: 'mock',
        amountPaise: 12000,
        transactionRef: 'RFND-DRV-102',
        status: 'refunded',
      },
    ]);

    const settlement = await SettlementModel.create({
      driverId,
      direction: 'admin_to_driver',
      amountPaise: 4000,
      mode: 'upi',
      reference: 'UPI-DRV-SET-1',
      settledDate: new Date('2026-12-25T00:00:00.000Z'),
      createdBy: adminId,
    });

    await LedgerEntryModel.create({
      bookingId: paidBooking._id,
      driverId,
      advancePaise: 24000,
      markupPaise: 20000,
      driverChargePaise: 100000,
      extraChargePaise: 10000,
      amountDuePaise: 4000,
      settled: true,
      settlementId: settlement._id,
      description: 'SINGLE trip JCS-DRV-101',
      createdBy: driverId,
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('enforces admin authentication and returns 404 for unknown drivers', async () => {
    const missingId = new mongoose.Types.ObjectId().toString();

    const unauth = await request(app).get(`/api/v1/admin/drivers/${driverId}/bookings`);
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .get(`/api/v1/admin/drivers/${driverId}/bookings`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(forbidden.status).toBe(403);

    const notFound = await request(app)
      .get(`/api/v1/admin/drivers/${missingId}/earnings`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(notFound.status).toBe(404);
  });

  it('GET /api/v1/admin/drivers/:driverId/bookings returns booking history with status filter', async () => {
    const allRes = await request(app)
      .get(`/api/v1/admin/drivers/${driverId}/bookings`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(allRes.status).toBe(200);
    expect(allRes.body.data.totalBookings).toBe(2);
    expect(allRes.body.data.bookings).toHaveLength(2);

    const filtered = await request(app)
      .get(`/api/v1/admin/drivers/${driverId}/bookings?status=SETTLED`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(filtered.status).toBe(200);
    expect(filtered.body.data.totalBookings).toBe(1);
    expect(filtered.body.data.bookings[0].bookingCode).toBe('JCS-DRV-101');
  });

  it('GET /api/v1/admin/drivers/:driverId/payments returns payment history and totals', async () => {
    const res = await request(app)
      .get(`/api/v1/admin/drivers/${driverId}/payments`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.payments).toHaveLength(4);
    expect(res.body.data.summary.advancePaidPaise).toBe(36000);
    expect(res.body.data.summary.balancePaidPaise).toBe(106000);
    expect(res.body.data.summary.refundedPaise).toBe(12000);
    expect(res.body.data.summary.netCollectedPaise).toBe(130000);
  });

  it('GET & PATCH /api/v1/admin/drivers/:driverId/documents lists and updates verification statuses', async () => {
    const listRes = await request(app)
      .get(`/api/v1/admin/drivers/${driverId}/documents`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.documents).toHaveLength(4);
    expect(listRes.body.data.documents[0].status).toBe('pending');

    const badDocId = await request(app)
      .patch(`/api/v1/admin/drivers/${driverId}/documents/passport`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'verified' });
    expect(badDocId.status).toBe(400);
    expect(badDocId.body.error.code).toBe('INVALID_DOCUMENT_ID');

    const missingReason = await request(app)
      .patch(`/api/v1/admin/drivers/${driverId}/documents/pan`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'rejected' });
    expect(missingReason.status).toBe(400);

    const verifyAadhaar = await request(app)
      .patch(`/api/v1/admin/drivers/${driverId}/documents/aadhaar`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'verified' });
    expect(verifyAadhaar.status).toBe(200);
    expect(verifyAadhaar.body.data.document.status).toBe('verified');

    const rejectPan = await request(app)
      .patch(`/api/v1/admin/drivers/${driverId}/documents/pan`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'rejected', rejectionReason: 'PAN card scan is blurry' });
    expect(rejectPan.status).toBe(200);
    expect(rejectPan.body.data.document.status).toBe('rejected');
    expect(rejectPan.body.data.document.rejectionReason).toBe('PAN card scan is blurry');

    const refreshed = await request(app)
      .get(`/api/v1/admin/drivers/${driverId}/documents`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(refreshed.status).toBe(200);
    const docs = refreshed.body.data.documents as Array<{
      documentId: string;
      status: string;
      rejectionReason: string | null;
    }>;
    expect(docs.find((d) => d.documentId === 'aadhaar')?.status).toBe('verified');
    expect(docs.find((d) => d.documentId === 'pan')?.status).toBe('rejected');
    expect(docs.find((d) => d.documentId === 'pan')?.rejectionReason).toBe(
      'PAN card scan is blurry',
    );

    const audit = await AuditLogModel.findOne({
      action: 'UPDATE_DRIVER_DOCUMENT_STATUS',
      'details.documentId': 'pan',
    }).lean();
    expect(audit).toBeTruthy();

    const notif = await NotificationModel.findOne({ userId: driverId }).lean();
    expect(notif).toBeTruthy();
  });

  it('GET /api/v1/admin/drivers/:driverId/earnings returns complete earnings and ledger summary', async () => {
    const res = await request(app)
      .get(`/api/v1/admin/drivers/${driverId}/earnings`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.tripCounts).toEqual({
      totalTrips: 2,
      completedTrips: 1,
      activeTrips: 0,
      cancelledTrips: 1,
    });
    expect(res.body.data.earnings).toEqual({
      driverChargePaise: 100000,
      extraChargePaise: 10000,
      grossDriverEarningsPaise: 110000,
      platformMarkupPaise: 20000,
      totalCustomerPaidPaise: 130000,
    });
    expect(res.body.data.ledgerSummary).toEqual({
      unsettledNetDuePaise: 0,
      settledNetDuePaise: 4000,
      adminToDriverSettledPaise: 4000,
      driverToAdminSettledPaise: 0,
    });
    expect(res.body.data.monthlyBreakdown).toEqual([
      {
        month: '2026-12',
        trips: 1,
        grossDriverEarningsPaise: 110000,
        extraChargePaise: 10000,
      },
    ]);
  });
});
