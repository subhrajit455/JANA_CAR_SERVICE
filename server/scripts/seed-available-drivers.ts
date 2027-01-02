import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { ENV } from '../src/config/env.js';
import { AcceptanceModel } from '../src/models/acceptance.model.js';
import { DriverProfileModel } from '../src/models/driver-profile.model.js';
import { TermsModel } from '../src/models/terms.model.js';
import { UserModel } from '../src/models/user.model.js';
import {
  encryptSensitive,
  maskAadhaar,
  maskBankAccount,
  maskPan,
} from '../src/utils/crypto.util.js';

interface AvailableDriverSeed {
  name: string;
  email: string;
  phone: string;
  area: string;
  pinCode: string;
  lat: number;
  lng: number;
  singleTripRupees: number;
  roundTripRupees: number;
  perKmRupees: number;
  hourlyRupees: number;
  ratingAvg: number;
  ratingCount: number;
  bankName: string;
  ifscCode: string;
}

const AVAILABLE_DRIVERS: AvailableDriverSeed[] = [
  {
    name: 'Sayan Bhattacharya',
    email: 'driver.avail1@janacar.demo',
    phone: '9800000201',
    area: 'Esplanade',
    pinCode: '700069',
    lat: 22.5675,
    lng: 88.3522,
    singleTripRupees: 550,
    roundTripRupees: 950,
    perKmRupees: 12,
    hourlyRupees: 250,
    ratingAvg: 4.8,
    ratingCount: 6,
    bankName: 'State Bank of India',
    ifscCode: 'SBIN0000142',
  },
  {
    name: 'Rohan Halder',
    email: 'driver.avail2@janacar.demo',
    phone: '9800000202',
    area: 'Ballygunge',
    pinCode: '700019',
    lat: 22.528,
    lng: 88.365,
    singleTripRupees: 600,
    roundTripRupees: 1050,
    perKmRupees: 14,
    hourlyRupees: 300,
    ratingAvg: 4.7,
    ratingCount: 4,
    bankName: 'HDFC Bank',
    ifscCode: 'HDFC0000101',
  },
  {
    name: 'Tirthankar Dey',
    email: 'driver.avail3@janacar.demo',
    phone: '9800000203',
    area: 'Salt Lake Sector V',
    pinCode: '700091',
    lat: 22.579,
    lng: 88.434,
    singleTripRupees: 500,
    roundTripRupees: 900,
    perKmRupees: 12,
    hourlyRupees: 250,
    ratingAvg: 4.9,
    ratingCount: 9,
    bankName: 'ICICI Bank',
    ifscCode: 'ICIC0000006',
  },
  {
    name: 'Sandip Ghosh',
    email: 'driver.avail4@janacar.demo',
    phone: '9800000204',
    area: 'Tollygunge',
    pinCode: '700033',
    lat: 22.498,
    lng: 88.345,
    singleTripRupees: 650,
    roundTripRupees: 1100,
    perKmRupees: 15,
    hourlyRupees: 300,
    ratingAvg: 4.5,
    ratingCount: 5,
    bankName: 'Axis Bank',
    ifscCode: 'UTIB0000005',
  },
  {
    name: 'Abhishek Mazumdar',
    email: 'driver.avail5@janacar.demo',
    phone: '9800000205',
    area: 'Howrah Station',
    pinCode: '711101',
    lat: 22.583,
    lng: 88.342,
    singleTripRupees: 700,
    roundTripRupees: 1200,
    perKmRupees: 16,
    hourlyRupees: 350,
    ratingAvg: 4.6,
    ratingCount: 3,
    bankName: 'Kotak Mahindra Bank',
    ifscCode: 'KKBK0000321',
  },
];

async function seedAvailableDrivers() {
  await connectDatabase();

  const [passwordHash, admin, driverTerms] = await Promise.all([
    bcrypt.hash('Driver@123', 10),
    UserModel.findOne({ role: 'admin' }).select('_id').lean(),
    TermsModel.findOne({ audience: 'driver', isActive: true }).sort({ version: -1 }).lean(),
  ]);

  let createdCount = 0;
  let existingUpdatedCount = 0;
  const now = new Date();

  for (let i = 0; i < AVAILABLE_DRIVERS.length; i++) {
    const item = AVAILABLE_DRIVERS[i]!;
    const idx = 201 + i;

    let user = await UserModel.findOne({
      $or: [{ email: item.email }, { phone: item.phone }],
    });

    if (!user) {
      user = await UserModel.create({
        name: item.name,
        email: item.email,
        phone: item.phone,
        passwordHash,
        role: 'driver',
        isBlocked: false,
      });
      createdCount += 1;
    } else {
      if (user.isBlocked) {
        user.isBlocked = false;
        await user.save();
      }
      existingUpdatedCount += 1;
    }

    const existingProfile = await DriverProfileModel.findOne({ userId: user._id });
    const verifiedEntry = {
      status: 'verified' as const,
      ...(admin ? { reviewedBy: admin._id } : {}),
      reviewedAt: now,
    };

    if (!existingProfile) {
      const fakeAadhaar = `999900002${String(idx).padStart(3, '0')}`;
      const fakePan = `JCSA${String.fromCharCode(65 + i)}20${String(idx).padStart(2, '0')}K`;
      const accountNo = `4000200030${String(idx).padStart(3, '0')}`;

      await DriverProfileModel.create({
        userId: user._id,
        dob: new Date(1988 + i, i % 12, 12 + i),
        photoPath: 'seed-photo.png',
        aadhaarEncrypted: encryptSensitive(fakeAadhaar),
        aadhaarMasked: maskAadhaar(fakeAadhaar),
        panEncrypted: encryptSensitive(fakePan),
        panMasked: maskPan(fakePan),
        licenceNumber: `WB01-AVAIL-2026-0${idx}`,
        licenceExpiry: new Date('2030-12-31'),
        documents: {
          aadhaarDocPath: 'seed-aadhaar.svg',
          panDocPath: 'seed-pan.svg',
          licenceDocPath: 'seed-licence.svg',
        },
        documentVerifications: {
          aadhaar: verifiedEntry,
          pan: verifiedEntry,
          licence: verifiedEntry,
          photo: verifiedEntry,
        },
        address: {
          house: `${21 + i}B`,
          street: `${item.area} Crossing`,
          area: item.area,
          city: ENV.DEFAULT_CITY,
          district: 'Kolkata',
          state: 'West Bengal',
          pinCode: item.pinCode,
        },
        location: {
          type: 'Point',
          coordinates: [item.lng, item.lat],
        },
        upiId: `driver${idx}@okaxis`,
        bankDetails: {
          accountHolderName: item.name,
          bankName: item.bankName,
          ifscCode: item.ifscCode,
          accountNumberEncrypted: encryptSensitive(accountNo),
          accountNumberMasked: maskBankAccount(accountNo),
        },
        singleTripChargePaise: item.singleTripRupees * 100,
        roundTripChargePaise: item.roundTripRupees * 100,
        perKmRatePaise: item.perKmRupees * 100,
        hourlyRatePaise: item.hourlyRupees * 100,
        registrationStep: 6,
        status: 'approved',
        isOnline: true,
        ratingAvg: item.ratingAvg,
        ratingCount: item.ratingCount,
      });
    } else {
      existingProfile.status = 'approved';
      existingProfile.isOnline = true;
      existingProfile.licenceExpiry = new Date('2030-12-31');
      existingProfile.location = {
        type: 'Point',
        coordinates: [item.lng, item.lat],
      };
      await existingProfile.save();
    }

    if (driverTerms) {
      const hasAccepted = await AcceptanceModel.exists({
        userId: user._id,
        audience: 'driver',
        version: driverTerms.version,
      });
      if (!hasAccepted) {
        await AcceptanceModel.create({
          userId: user._id,
          audience: 'driver',
          termsId: driverTerms._id,
          version: driverTerms.version,
        });
      }
    }
  }

  console.log(
    `Available drivers ready: ${createdCount} newly created, ${existingUpdatedCount} verified online.`,
  );
}

seedAvailableDrivers()
  .catch((err) => {
    console.error('Failed to seed available drivers:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
