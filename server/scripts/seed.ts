import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { ENV } from '../src/config/env.js';
import type { BookingStatus, TripType } from '../src/constants/enums.js';
import { AcceptanceModel } from '../src/models/acceptance.model.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { BookingModel } from '../src/models/booking.model.js';
import { CarModel } from '../src/models/car.model.js';
import { CustomerProfileModel } from '../src/models/customer-profile.model.js';
import { DriverProfileModel } from '../src/models/driver-profile.model.js';
import { LedgerEntryModel } from '../src/models/ledger-entry.model.js';
import { NotificationModel } from '../src/models/notification.model.js';
import { OtpModel } from '../src/models/otp.model.js';
import { PaymentModel } from '../src/models/payment.model.js';
import { PayoutRequestModel } from '../src/models/payout-request.model.js';
import { ReviewModel } from '../src/models/review.model.js';
import { SavedPlaceModel } from '../src/models/saved-place.model.js';
import { SettingsModel } from '../src/models/settings.model.js';
import { SettlementModel } from '../src/models/settlement.model.js';
import { TermsModel } from '../src/models/terms.model.js';
import { UserModel } from '../src/models/user.model.js';
import { WhatsAppLogModel } from '../src/models/whatsapp-log.model.js';
import {
  encryptSensitive,
  maskAadhaar,
  maskBankAccount,
  maskPan,
} from '../src/utils/crypto.util.js';
import {
  calculateTripEndCharges,
  calculateTripPricing,
  estimateRoadDistanceKm,
} from '../src/utils/fare.util.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../storage/uploads');

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function makeSampleDocSvg(title: string, subtitle: string, accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <rect width="640" height="400" rx="16" fill="#F6F7F9" stroke="#14213D" stroke-width="4"/>
  <rect x="0" y="0" width="640" height="72" rx="12" fill="#14213D"/>
  <text x="32" y="44" font-family="sans-serif" font-size="22" font-weight="bold" fill="#F4B400">${title}</text>
  <rect x="32" y="104" width="140" height="160" rx="8" fill="#E2E8F0" stroke="#94A3B8" stroke-width="2"/>
  <circle cx="102" cy="160" r="28" fill="#94A3B8"/>
  <rect x="62" y="200" width="80" height="44" rx="8" fill="#94A3B8"/>
  <text x="200" y="136" font-family="sans-serif" font-size="20" font-weight="bold" fill="#14213D">${subtitle}</text>
  <text x="200" y="176" font-family="monospace" font-size="18" fill="#334155">JANA CAR SERVICE — VERIFIED KYC DEMO</text>
  <rect x="200" y="208" width="240" height="14" rx="4" fill="#CBD5E1"/>
  <rect x="200" y="236" width="180" height="14" rx="4" fill="#CBD5E1"/>
  <rect x="32" y="310" width="576" height="52" rx="8" fill="${accent}"/>
  <text x="52" y="343" font-family="monospace" font-size="18" font-weight="bold" fill="#FFFFFF">SAMPLE DOCUMENT FOR ADMIN PREVIEW</text>
</svg>`;
}

function ensureSeedFiles() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const pngFiles = ['default-avatar.png', 'seed-photo.png', 'seed-car.png'];
  for (const f of pngFiles) {
    const p = path.join(UPLOADS_DIR, f);
    if (!fs.existsSync(p)) {
      fs.writeFileSync(p, TINY_PNG);
    }
  }
  fs.writeFileSync(
    path.join(UPLOADS_DIR, 'seed-aadhaar.svg'),
    makeSampleDocSvg('AADHAAR IDENTITY CARD', 'XXXX-XXXX-1001 (Sample)', '#1E7F4F'),
  );
  fs.writeFileSync(
    path.join(UPLOADS_DIR, 'seed-pan.svg'),
    makeSampleDocSvg('INCOME TAX PAN CARD', 'DEMOA1001Z (Sample)', '#14213D'),
  );
  fs.writeFileSync(
    path.join(UPLOADS_DIR, 'seed-licence.svg'),
    makeSampleDocSvg('DRIVING LICENCE', 'WB01-DEMO-2020 (Sample)', '#1E7F4F'),
  );
}

const KOLKATA_SPOTS = [
  { area: 'Park Street', lat: 22.555, lng: 88.352 },
  { area: 'Salt Lake Sector V', lat: 22.579, lng: 88.434 },
  { area: 'Ballygunge', lat: 22.528, lng: 88.365 },
  { area: 'New Town', lat: 22.586, lng: 88.475 },
  { area: 'Howrah Station', lat: 22.583, lng: 88.342 },
  { area: 'Tollygunge', lat: 22.498, lng: 88.345 },
  { area: 'Dum Dum', lat: 22.625, lng: 88.418 },
  { area: 'Behala', lat: 22.501, lng: 88.318 },
  { area: 'Jadavpur', lat: 22.495, lng: 88.371 },
  { area: 'Garia', lat: 22.465, lng: 88.391 },
  { area: 'Alipore', lat: 22.532, lng: 88.332 },
  { area: 'Shyambazar', lat: 22.601, lng: 88.373 },
];

async function seed() {
  await connectDatabase();
  ensureSeedFiles();

  await Promise.all([
    UserModel.deleteMany({}),
    DriverProfileModel.deleteMany({}),
    CustomerProfileModel.deleteMany({}),
    CarModel.deleteMany({}),
    SavedPlaceModel.deleteMany({}),
    BookingModel.deleteMany({}),
    PaymentModel.deleteMany({}),
    PayoutRequestModel.deleteMany({}),
    LedgerEntryModel.deleteMany({}),
    SettlementModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    WhatsAppLogModel.deleteMany({}),
    ReviewModel.deleteMany({}),
    SettingsModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
    TermsModel.deleteMany({}),
    AcceptanceModel.deleteMany({}),
    OtpModel.deleteMany({}),
  ]);

  const settings = await SettingsModel.create({
    key: 'platform',
    markupType: 'fixed',
    markupValue: 20000, // ₹200 fixed markup
    hourlyRatePaise: 25000, // ₹250/hr
    minimumHours: 2,
    extraHourRatePaise: 30000, // ₹300/hr overtime
    perKmRatePaise: 1200, // ₹12/km platform base rate
    advancePercent: 20,
    driverResponseMinutes: 10,
    freeCancelHoursBeforePickup: 2,
    searchRadiusKm: 15,
    adminUpiId: 'janacarservice@okaxis',
    adminUpiName: 'Jana Car Service',
  });

  const [adminPass, driverPass, customerPass] = await Promise.all([
    bcrypt.hash('Admin@123', 10),
    bcrypt.hash('Driver@123', 10),
    bcrypt.hash('Customer@123', 10),
  ]);

  const admin = await UserModel.create({
    name: 'Jana Admin',
    email: 'admin@janacar.demo',
    phone: '9000000000',
    passwordHash: adminPass,
    role: 'admin',
  });

  const [customerTerms, driverTerms] = await Promise.all([
    TermsModel.create({
      audience: 'customer',
      version: 1,
      title: 'Customer Terms & Cancellation Policy (v1)',
      content:
        'Customers own the booked vehicle and ensure valid registration and insurance. Advance payment confirms the booking. Free cancellation is available up to 2 hours before pickup.',
      isActive: true,
      publishedBy: admin._id,
    }),
    TermsModel.create({
      audience: 'driver',
      version: 1,
      title: 'Driver Partner Agreement (v1)',
      content:
        'Drivers must carry a valid driving licence, collect balance via UPI QR or cash OTP, and settle platform dues periodically with Jana Car Service.',
      isActive: true,
      publishedBy: admin._id,
    }),
  ]);

  const driverNames = [
    'Subhashis Roy',
    'Ramesh Mondal',
    'Anirban Das',
    'Biplab Sen',
    'Koushik Chatterjee',
    'Tapas Ghosh',
    'Debashis Dutta',
    'Pradip Biswas',
    'Sujoy Saha',
    'Manojit Paul',
    'Arijit Mukherjee',
    'Soumen Naskar',
  ];

  const driverStatuses: Array<'approved' | 'pending' | 'rejected' | 'deactivated'> = [
    'approved',
    'approved',
    'approved',
    'approved',
    'approved',
    'approved',
    'approved',
    'approved',
    'pending',
    'pending',
    'rejected',
    'deactivated',
  ];

  const drivers: Array<{
    userId: string;
    singleTripChargePaise: number;
    roundTripChargePaise: number;
    perKmRatePaise: number;
    hourlyRatePaise: number;
    upiId: string;
    name: string;
  }> = [];

  for (let i = 0; i < 12; i++) {
    const idx = i + 1;
    const spot = KOLKATA_SPOTS[i]!;
    const status = driverStatuses[i]!;
    const singleTripChargePaise = (500 + (i % 4) * 100) * 100; // ₹500 - ₹800
    const roundTripChargePaise = (900 + (i % 4) * 150) * 100; // ₹900 - ₹1350
    const perKmRatePaise = (12 + (i % 4) * 2) * 100; // ₹12 - ₹18/km
    const hourlyRatePaise = (250 + (i % 3) * 50) * 100; // ₹250 - ₹350/hr
    const upiId = `driver${idx}@okaxis`;

    const user = await UserModel.create({
      name: driverNames[i]!,
      email: `driver${idx}@janacar.demo`,
      phone: `98000001${String(idx).padStart(2, '0')}`,
      passwordHash: driverPass,
      role: 'driver',
    });

    const fakeAadhaar = `9999000010${String(idx).padStart(2, '0')}`;
    const fakePan = `DEMO${String.fromCharCode(65 + i)}10${String(idx).padStart(2, '0')}Z`;

    await DriverProfileModel.create({
      userId: user._id,
      dob: new Date(1985 + (i % 10), i % 12, 10 + i),
      photoPath: 'seed-photo.png',
      aadhaarEncrypted: encryptSensitive(fakeAadhaar),
      aadhaarMasked: maskAadhaar(fakeAadhaar),
      panEncrypted: encryptSensitive(fakePan),
      panMasked: maskPan(fakePan),
      licenceNumber: `WB01-DEMO-2020-00${String(idx).padStart(2, '0')}`,
      licenceExpiry: new Date('2030-12-31'),
      documents: {
        aadhaarDocPath: 'seed-aadhaar.svg',
        panDocPath: 'seed-pan.svg',
        licenceDocPath: 'seed-licence.svg',
      },
      address: {
        house: `${12 + i}A`,
        street: `${spot.area} Main Road`,
        area: spot.area,
        city: ENV.DEFAULT_CITY,
        district: 'Kolkata',
        state: 'West Bengal',
        pinCode: `7000${String(10 + idx).padStart(2, '0')}`,
      },
      location: {
        type: 'Point',
        coordinates: [spot.lng, spot.lat],
      },
      upiId,
      bankDetails: {
        accountHolderName: driverNames[i]!,
        bankName: idx % 2 === 0 ? 'HDFC Bank' : 'State Bank of India',
        ifscCode: idx % 2 === 0 ? 'HDFC0000101' : 'SBIN0000142',
        accountNumberEncrypted: encryptSensitive(`3000100020${String(idx).padStart(2, '0')}`),
        accountNumberMasked: maskBankAccount(`3000100020${String(idx).padStart(2, '0')}`),
      },
      singleTripChargePaise,
      roundTripChargePaise,
      perKmRatePaise,
      hourlyRatePaise,
      registrationStep: 6,
      status,
      rejectionReason: status === 'rejected' ? 'Blurred driving licence scan' : undefined,
      isOnline: status === 'approved' && i < 6,
      ratingAvg: status === 'approved' ? 4.6 : 0,
      ratingCount: status === 'approved' ? 2 : 0,
    });

    await AcceptanceModel.create({
      userId: user._id,
      audience: 'driver',
      termsId: driverTerms._id,
      version: driverTerms.version,
    });

    drivers.push({
      userId: String(user._id),
      singleTripChargePaise,
      roundTripChargePaise,
      perKmRatePaise,
      hourlyRatePaise,
      upiId,
      name: driverNames[i]!,
    });
  }

  const customerNames = [
    'Arindam Banerjee',
    'Priya Sengupta',
    'Siddharth Bose',
    'Moumita Mitra',
    'Ritwik Chakraborty',
    'Ananya Kar',
  ];

  const carModels = [
    { make: 'Maruti Suzuki', modelName: 'Swift', fuel: 'petrol', transmission: 'manual' },
    { make: 'Hyundai', modelName: 'Creta', fuel: 'diesel', transmission: 'automatic' },
    { make: 'Tata', modelName: 'Nexon', fuel: 'electric', transmission: 'automatic' },
    { make: 'Honda', modelName: 'City', fuel: 'petrol', transmission: 'manual' },
    { make: 'Toyota', modelName: 'Innova Hycross', fuel: 'hybrid', transmission: 'automatic' },
    { make: 'Kia', modelName: 'Seltos', fuel: 'petrol', transmission: 'automatic' },
    { make: 'Mahindra', modelName: 'XUV700', fuel: 'diesel', transmission: 'automatic' },
    { make: 'Maruti Suzuki', modelName: 'Baleno', fuel: 'cng', transmission: 'manual' },
    { make: 'Volkswagen', modelName: 'Virtus', fuel: 'petrol', transmission: 'automatic' },
  ] as const;

  const customers: Array<{ userId: string; carIds: string[] }> = [];
  let carCounter = 0;

  for (let i = 0; i < 6; i++) {
    const idx = i + 1;
    const spot = KOLKATA_SPOTS[i]!;
    const dropSpot = KOLKATA_SPOTS[(i + 3) % KOLKATA_SPOTS.length]!;
    const user = await UserModel.create({
      name: customerNames[i]!,
      email: `customer${idx}@janacar.demo`,
      phone: `97000002${String(idx).padStart(2, '0')}`,
      passwordHash: customerPass,
      role: 'customer',
    });

    await CustomerProfileModel.create({
      userId: user._id,
      defaultAddress: `${20 + i} ${spot.area}, ${ENV.DEFAULT_CITY}`,
      defaultLocation: { type: 'Point', coordinates: [spot.lng, spot.lat] },
    });

    await SavedPlaceModel.create([
      {
        customerId: user._id,
        label: 'Home',
        address: `${20 + i} ${spot.area}, ${ENV.DEFAULT_CITY}`,
        location: { type: 'Point', coordinates: [spot.lng, spot.lat] },
      },
      {
        customerId: user._id,
        label: 'Office',
        address: `Tower B, ${dropSpot.area}, ${ENV.DEFAULT_CITY}`,
        location: { type: 'Point', coordinates: [dropSpot.lng, dropSpot.lat] },
      },
    ]);

    await AcceptanceModel.create({
      userId: user._id,
      audience: 'customer',
      termsId: customerTerms._id,
      version: customerTerms.version,
    });

    const numCars = i % 2 === 0 ? 2 : 1;
    const carIds: string[] = [];
    for (let c = 0; c < numCars; c++) {
      const template = carModels[carCounter % carModels.length]!;
      carCounter += 1;
      const car = await CarModel.create({
        customerId: user._id,
        make: template.make,
        modelName: template.modelName,
        registrationNumber: `WB02AB${1000 + carCounter * 11}`,
        fuel: template.fuel,
        transmission: template.transmission,
        photoPath: 'seed-car.png',
      });
      carIds.push(String(car._id));
    }

    customers.push({ userId: String(user._id), carIds });
  }

  const statusPlan: BookingStatus[] = [
    'SETTLED',
    'SETTLED',
    'SETTLED',
    'SETTLED',
    'SETTLED',
    'PAID',
    'PAID',
    'PAID',
    'PAID',
    'PAID',
    'ENDED', // overtime due
    'ENDED',
    'STARTED',
    'STARTED',
    'ACCEPTED',
    'ACCEPTED',
    'CONFIRMED',
    'CONFIRMED',
    'PENDING_PAYMENT',
    'PENDING_PAYMENT',
    'CANCELLED',
    'REJECTED',
    'REFUNDED',
    'SETTLED',
    'PAID',
  ];

  const tripTypes: TripType[] = ['single', 'round', 'hourly'];

  const unsettledLedgersByDriver = new Map<string, Array<{ id: string; amountDuePaise: number }>>();

  for (let i = 0; i < 25; i++) {
    const status = statusPlan[i]!;
    const tripType = tripTypes[i % 3]!;
    const cust = customers[i % customers.length]!;
    const drv = drivers[i % 8]!;
    const carId = cust.carIds[0]!;
    const pickupSpot = KOLKATA_SPOTS[i % KOLKATA_SPOTS.length]!;
    const dropSpot = KOLKATA_SPOTS[(i + 4) % KOLKATA_SPOTS.length]!;

    const isHistorical = ['SETTLED', 'PAID', 'CANCELLED', 'REJECTED', 'REFUNDED'].includes(status);
    const daysAgo = isHistorical ? Math.max(1, 55 - i * 2) : 0;
    const startTime =
      daysAgo > 0
        ? new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000)
        : new Date(Date.now() + (i - 12) * 3 * 60 * 60 * 1000);

    const expectedHours = tripType === 'hourly' ? 2 + (i % 4) : tripType === 'round' ? 4 : 2;
    const routeDistanceKm = estimateRoadDistanceKm(pickupSpot, dropSpot);
    const pricing = calculateTripPricing({
      tripType,
      singleTripChargePaise: drv.singleTripChargePaise,
      roundTripChargePaise: drv.roundTripChargePaise,
      hourlyRatePaise: settings.hourlyRatePaise,
      driverHourlyRatePaise: drv.hourlyRatePaise,
      minimumHours: settings.minimumHours,
      hours: expectedHours,
      distanceKm: routeDistanceKm,
      perKmRatePaise: drv.perKmRatePaise,
      markupType: settings.markupType,
      markupValue: settings.markupValue,
      advancePercent: settings.advancePercent,
    });

    const expectedEndTime = new Date(startTime.getTime() + pricing.billedHours * 60 * 60 * 1000);
    const hasOvertime = status === 'ENDED' && tripType === 'hourly';
    const endCharges = hasOvertime
      ? calculateTripEndCharges({
          tripType,
          bookedHours: pricing.billedHours,
          actualHours: pricing.billedHours + 1,
          extraHourRatePaise: settings.extraHourRatePaise,
          totalPaise: pricing.totalPaise,
          advancePaise: pricing.advancePaise,
        })
      : { extraHours: 0, extraChargePaise: 0, balancePaise: pricing.balancePaise };

    const bookingCode = `JCS-${1001 + i}`;
    const booking = await BookingModel.create({
      bookingCode,
      customerId: cust.userId,
      driverId: drv.userId,
      carId,
      tripType,
      pickupAddress: `${10 + i} ${pickupSpot.area}, ${ENV.DEFAULT_CITY}`,
      pickupLocation: { type: 'Point', coordinates: [pickupSpot.lng, pickupSpot.lat] },
      dropAddress: `${40 + i} ${dropSpot.area}, ${ENV.DEFAULT_CITY}`,
      dropLocation: { type: 'Point', coordinates: [dropSpot.lng, dropSpot.lat] },
      startTime,
      expectedHours,
      expectedEndTime,
      actualStartTime: ['STARTED', 'ENDED', 'PAID', 'SETTLED'].includes(status) ? startTime : undefined,
      actualEndTime: ['ENDED', 'PAID', 'SETTLED'].includes(status) ? expectedEndTime : undefined,
      bookedHours: pricing.billedHours,
      distanceKm: routeDistanceKm,
      perKmRatePaise: pricing.perKmRatePaise,
      driverChargePaise: pricing.driverChargePaise,
      markupPaise: pricing.markupPaise,
      totalPaise: pricing.totalPaise,
      advancePercent: pricing.advancePercent,
      advancePaise: pricing.advancePaise,
      extraHourRatePaise: settings.extraHourRatePaise,
      extraHours: endCharges.extraHours,
      extraChargePaise: endCharges.extraChargePaise,
      balancePaise: endCharges.balancePaise,
      amountDuePaise: pricing.amountDuePaise,
      balanceMode: ['PAID', 'SETTLED'].includes(status) ? (i % 2 === 0 ? 'qr' : 'cash') : undefined,
      status,
      otpCode: ['CONFIRMED', 'ACCEPTED', 'STARTED'].includes(status) ? '123456' : undefined,
      otpExpiresAt: ['CONFIRMED', 'ACCEPTED', 'STARTED'].includes(status)
        ? new Date(Date.now() + 24 * 60 * 60 * 1000)
        : undefined,
      responseDeadlineAt: new Date(Date.now() + settings.driverResponseMinutes * 60 * 1000),
      razorpayOrderId: `order_seed_${1001 + i}`,
      razorpayPaymentId: status !== 'PENDING_PAYMENT' ? `pay_seed_${1001 + i}` : undefined,
      webhookEventIds: status !== 'PENDING_PAYMENT' ? [`evt_seed_${1001 + i}`] : [],
      refundAmountPaise: status === 'REFUNDED' ? pricing.advancePaise : 0,
      liveLocation:
        status === 'STARTED'
          ? { type: 'Point', coordinates: [pickupSpot.lng, pickupSpot.lat] }
          : undefined,
      liveLocationUpdatedAt: status === 'STARTED' ? new Date() : undefined,
      priceLockedAt: status !== 'PENDING_PAYMENT' ? startTime : undefined,
      rejectionReason: status === 'REJECTED' ? 'Driver busy on another route' : undefined,
      cancellationReason: status === 'CANCELLED' ? 'Customer cancelled trip' : undefined,
      cancelledBy: status === 'CANCELLED' ? 'customer' : undefined,
      createdAt: startTime,
    });

    // Advance payment record
    if (status !== 'PENDING_PAYMENT') {
      await PaymentModel.create({
        bookingId: booking._id,
        customerId: cust.userId,
        type: 'advance',
        mode: 'mock',
        amountPaise: pricing.advancePaise,
        providerOrderId: `order_seed_${1001 + i}`,
        providerPaymentId: `pay_seed_${1001 + i}`,
        webhookEventId: `evt_seed_${1001 + i}`,
        transactionRef: `RZP-ADV-${1001 + i}`,
        status: 'paid',
        verifiedAt: startTime,
        createdAt: startTime,
      });
    } else {
      await PaymentModel.create({
        bookingId: booking._id,
        customerId: cust.userId,
        type: 'advance',
        mode: 'mock',
        amountPaise: pricing.advancePaise,
        providerOrderId: `order_seed_${1001 + i}`,
        transactionRef: `RZP-PEND-${1001 + i}`,
        status: 'pending',
        createdAt: startTime,
      });
    }

    // Balance payment record for PAID / SETTLED
    if (['PAID', 'SETTLED'].includes(status)) {
      await PaymentModel.create({
        bookingId: booking._id,
        customerId: cust.userId,
        type: 'balance',
        mode: i % 2 === 0 ? 'upi_qr' : 'cash',
        amountPaise: endCharges.balancePaise,
        upiId: i % 2 === 0 ? drv.upiId : undefined,
        transactionRef: `BAL-${bookingCode}`,
        status: 'paid',
        verifiedAt: expectedEndTime,
        createdAt: expectedEndTime,
      });

      const ledger = await LedgerEntryModel.create({
        bookingId: booking._id,
        driverId: drv.userId,
        advancePaise: pricing.advancePaise,
        markupPaise: pricing.markupPaise,
        driverChargePaise: pricing.driverChargePaise,
        extraChargePaise: endCharges.extraChargePaise,
        amountDuePaise: pricing.amountDuePaise,
        settled: status === 'SETTLED',
        description: `${tripType.toUpperCase()} trip ${bookingCode}`,
        createdBy: admin._id,
        createdAt: expectedEndTime,
      });

      if (status === 'PAID') {
        const list = unsettledLedgersByDriver.get(drv.userId) ?? [];
        list.push({ id: String(ledger._id), amountDuePaise: pricing.amountDuePaise });
        unsettledLedgersByDriver.set(drv.userId, list);
      }

      if (status === 'SETTLED') {
        const settlement = await SettlementModel.create({
          driverId: drv.userId,
          direction: pricing.amountDuePaise >= 0 ? 'admin_to_driver' : 'driver_to_admin',
          amountPaise: Math.abs(pricing.amountDuePaise) || 100,
          mode: 'upi',
          reference: `SETTLE-${bookingCode}`,
          settledDate: expectedEndTime,
          note: `Auto-seeded settlement for ${bookingCode}`,
          ledgerIds: [ledger._id],
          createdBy: admin._id,
        });
        ledger.settlementId = settlement._id;
        await ledger.save();
      }

      if (i < 6) {
        await ReviewModel.create({
          bookingId: booking._id,
          customerId: cust.userId,
          driverId: drv.userId,
          rating: i % 2 === 0 ? 5 : 4,
          comment: i % 2 === 0 ? 'Punctual and courteous driver!' : 'Smooth trip.',
        });
      }
    }

    if (status === 'REFUNDED' || status === 'REJECTED') {
      await PaymentModel.create({
        bookingId: booking._id,
        customerId: cust.userId,
        type: 'refund',
        mode: 'mock',
        amountPaise: pricing.advancePaise,
        providerRefundId: `rfnd_seed_${1001 + i}`,
        transactionRef: `RFND-${bookingCode}`,
        status: 'refunded',
        refundMarkedBy: admin._id,
        refundMarkedAt: startTime,
        createdAt: startTime,
      });
    }
  }

  await NotificationModel.create([
    {
      userId: drivers[0]!.userId,
      title: 'Welcome to Jana Car Service',
      message: 'Your driver account is approved and active.',
      type: 'new_driver',
    },
    {
      userId: customers[0]!.userId,
      title: 'Booking Confirmed',
      message: 'Advance payment confirmed. Your Start OTP is ready in Live Booking.',
      type: 'booking_confirmed',
    },
  ]);

  await WhatsAppLogModel.create([
    {
      userId: drivers[0]!.userId,
      phone: '9800000101',
      templateName: 'booking_accepted',
      message: 'Booking JCS-1015 assigned. Start trip with customer OTP.',
      provider: 'mock',
      status: 'mocked',
      providerResponse: 'Seeded mock WhatsApp log',
    },
  ]);

  await AuditLogModel.create([
    {
      adminId: admin._id,
      action: 'SEED_DATABASE',
      targetType: 'system',
      targetId: 'seed',
      details: { city: ENV.DEFAULT_CITY, bookingsCount: 25 },
    },
  ]);

  console.log('Seed completed successfully!');
  console.log('Demo logins:');
  console.log('  Admin:    admin@janacar.demo / Admin@123');
  console.log('  Driver:   driver1@janacar.demo / Driver@123');
  console.log('  Customer: customer1@janacar.demo / Customer@123');

  await disconnectDatabase();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
