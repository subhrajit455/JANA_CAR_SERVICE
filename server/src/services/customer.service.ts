import { BOOKING_BUFFER_MINUTES, type TripType } from '../constants/enums.js';
import { BookingModel } from '../models/booking.model.js';
import { CarModel } from '../models/car.model.js';
import { CustomerProfileModel } from '../models/customer-profile.model.js';
import { DriverProfileModel } from '../models/driver-profile.model.js';
import { ReviewModel } from '../models/review.model.js';
import { SavedPlaceModel } from '../models/saved-place.model.js';
import { UserModel } from '../models/user.model.js';
import { calculateTripPricing } from '../utils/fare.util.js';
import { AppError } from '../utils/response.util.js';
import { resolveRouteDistanceKm } from './map.service.js';
import { getPlatformSettings } from './settings.service.js';

export async function getCustomerOwnProfile(userId: string) {
  const [user, profile, cars, savedPlaces] = await Promise.all([
    UserModel.findById(userId).lean(),
    CustomerProfileModel.findOne({ userId }).lean(),
    CarModel.find({ customerId: userId }).sort({ createdAt: -1 }).lean(),
    SavedPlaceModel.find({ customerId: userId }).sort({ createdAt: -1 }).lean(),
  ]);
  if (!user) throw new AppError('Customer not found', 404, 'NOT_FOUND');
  return { user, profile, cars, savedPlaces };
}

export async function updateCustomerProfile(
  userId: string,
  input: {
    name?: string;
    phone?: string;
    defaultAddress?: string;
    lat?: number;
    lng?: number;
    photoPath?: string;
  },
) {
  const user = await UserModel.findById(userId);
  if (!user) throw new AppError('Customer not found', 404, 'NOT_FOUND');

  if (input.name) user.name = input.name;
  if (input.phone && input.phone !== user.phone) {
    const exists = await UserModel.findOne({ phone: input.phone, _id: { $ne: userId } }).lean();
    if (exists) throw new AppError('Phone number already in use', 409, 'DUPLICATE_PHONE');
    user.phone = input.phone;
  }
  await user.save();

  const profileUpdate: Record<string, unknown> = {};
  if (input.photoPath !== undefined) profileUpdate.photoPath = input.photoPath;
  if (input.defaultAddress !== undefined) profileUpdate.defaultAddress = input.defaultAddress;
  if (input.lat !== undefined && input.lng !== undefined) {
    profileUpdate.defaultLocation = { type: 'Point', coordinates: [input.lng, input.lat] };
  }

  const profile = await CustomerProfileModel.findOneAndUpdate(
    { userId },
    { $set: profileUpdate },
    { new: true, upsert: true },
  ).lean();

  return { user, profile };
}

export async function listCustomerCars(customerId: string) {
  return CarModel.find({ customerId }).sort({ createdAt: -1 }).lean();
}

export async function createCustomerCar(
  customerId: string,
  input: {
    make: string;
    modelName: string;
    registrationNumber: string;
    fuel: string;
    transmission: string;
    photoPath?: string;
    photoPaths?: string[];
  },
) {
  const photoPaths = input.photoPaths?.length
    ? input.photoPaths.slice(0, 3)
    : input.photoPath
      ? [input.photoPath]
      : [];
  return CarModel.create({
    customerId,
    make: input.make,
    modelName: input.modelName,
    registrationNumber: input.registrationNumber.toUpperCase(),
    fuel: input.fuel,
    transmission: input.transmission,
    photoPath: photoPaths[0],
    photoPaths,
  });
}

export async function updateCustomerCar(
  customerId: string,
  carId: string,
  input: {
    make: string;
    modelName: string;
    registrationNumber: string;
    fuel: string;
    transmission: string;
    photoPath?: string;
    uploadedPhotos?: string[];
    existingPhotoPaths?: string[];
  },
) {
  const existingCar = await CarModel.findOne({ _id: carId, customerId });
  if (!existingCar) throw new AppError('Car not found', 404, 'NOT_FOUND');

  const currentPhotos = existingCar.photoPaths?.length
    ? existingCar.photoPaths
    : existingCar.photoPath
      ? [existingCar.photoPath]
      : [];

  const uploaded = input.uploadedPhotos?.length
    ? input.uploadedPhotos
    : input.photoPath
      ? [input.photoPath]
      : [];

  let nextPhotos = currentPhotos;
  if (input.existingPhotoPaths !== undefined) {
    const allowedSet = new Set(currentPhotos);
    const kept = input.existingPhotoPaths.filter((p) => allowedSet.has(p));
    if (kept.length + uploaded.length > 3) {
      throw new AppError('Maximum 3 photos allowed per car', 400, 'MAX_PHOTOS_EXCEEDED');
    }
    nextPhotos = [...kept, ...uploaded].slice(0, 3);
  } else if (uploaded.length > 0) {
    if (currentPhotos.length + uploaded.length > 3) {
      throw new AppError('Maximum 3 photos allowed per car', 400, 'MAX_PHOTOS_EXCEEDED');
    }
    nextPhotos = [...currentPhotos, ...uploaded].slice(0, 3);
  }

  existingCar.make = input.make;
  existingCar.modelName = input.modelName;
  existingCar.registrationNumber = input.registrationNumber.toUpperCase();
  existingCar.fuel = input.fuel as typeof existingCar.fuel;
  existingCar.transmission = input.transmission as typeof existingCar.transmission;
  existingCar.photoPaths = nextPhotos;
  existingCar.photoPath = nextPhotos[0];
  await existingCar.save();

  return existingCar;
}

export async function deleteCustomerCar(customerId: string, carId: string) {
  const activeBooking = await BookingModel.findOne({
    carId,
    status: { $in: ['PENDING_PAYMENT', 'CONFIRMED', 'ACCEPTED', 'STARTED', 'ENDED'] },
  }).lean();
  if (activeBooking) {
    throw new AppError('Cannot delete car with an active booking', 400, 'CAR_IN_USE');
  }

  const deleted = await CarModel.findOneAndDelete({ _id: carId, customerId });
  if (!deleted) throw new AppError('Car not found', 404, 'NOT_FOUND');
}

export async function listSavedPlaces(customerId: string) {
  return SavedPlaceModel.find({ customerId }).sort({ createdAt: -1 }).lean();
}

export async function createSavedPlace(
  customerId: string,
  input: { label: string; address: string; lat: number; lng: number },
) {
  return SavedPlaceModel.create({
    customerId,
    label: input.label,
    address: input.address,
    location: { type: 'Point', coordinates: [input.lng, input.lat] },
  });
}

export async function deleteSavedPlace(customerId: string, placeId: string) {
  const deleted = await SavedPlaceModel.findOneAndDelete({ _id: placeId, customerId });
  if (!deleted) throw new AppError('Saved place not found', 404, 'NOT_FOUND');
}

export interface NearbyDriverResult {
  driverId: string;
  name: string;
  photoPath: string;
  ratingAvg: number;
  ratingCount: number;
  distanceKm: number;
  tripType: TripType;
  billedHours: number;
  routeDistanceKm: number;
  billableKm: number;
  totalPaise: number;
  advancePaise: number;
  balancePaise: number;
  licenceVerified: boolean;
  area: string;
  city: string;
  approxLocation?: { lat: number; lng: number };
  expandedSearch?: boolean;
  appliedRadiusKm?: number;
}

interface NearbyAggRow {
  userId: unknown;
  photoPath: string;
  singleTripChargePaise: number;
  roundTripChargePaise: number;
  perKmRatePaise?: number;
  hourlyRatePaise?: number;
  ratingAvg: number;
  ratingCount: number;
  distanceMeters: number;
  address: { area: string; city: string };
  location?: { type: string; coordinates: [number, number] };
  user: { _id: unknown; name: string; isBlocked: boolean };
}

async function aggregateNearbyDrivers(
  lat: number,
  lng: number,
  maxDistanceMeters: number,
): Promise<NearbyAggRow[]> {
  return DriverProfileModel.aggregate<NearbyAggRow>([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [lng, lat] },
        distanceField: 'distanceMeters',
        maxDistance: maxDistanceMeters,
        spherical: true,
        query: {
          status: 'approved',
          isOnline: true,
          licenceExpiry: { $gt: new Date() },
        },
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: 'userId',
        foreignField: '_id',
        as: 'user',
      },
    },
    { $unwind: '$user' },
    { $match: { 'user.isBlocked': false } },
    {
      $project: {
        userId: 1,
        photoPath: 1,
        singleTripChargePaise: 1,
        roundTripChargePaise: 1,
        perKmRatePaise: 1,
        hourlyRatePaise: 1,
        ratingAvg: 1,
        ratingCount: 1,
        distanceMeters: 1,
        'address.area': 1,
        'address.city': 1,
        'location.coordinates': 1,
        'user._id': 1,
        'user.name': 1,
        'user.isBlocked': 1,
      },
    },
  ]);
}

export async function searchNearbyDrivers(params: {
  lat: number;
  lng: number;
  dropLat?: number;
  dropLng?: number;
  tripType: TripType;
  startTime: string;
  expectedHours: number;
  sortBy: 'nearest' | 'cheapest' | 'best_match';
  maxTotalRupees?: number;
  maxDistanceKm?: number;
  minRating?: number;
}): Promise<NearbyDriverResult[]> {
  const settings = await getPlatformSettings();
  const baseRadiusKm = params.maxDistanceKm
    ? Math.min(params.maxDistanceKm, settings.searchRadiusKm)
    : settings.searchRadiusKm;

  const requestedStart = new Date(params.startTime);
  if (Number.isNaN(requestedStart.getTime())) {
    throw new AppError('Invalid startTime', 400, 'INVALID_DATE');
  }

  const windowHours =
    params.tripType === 'single' ? 2 : params.tripType === 'round' ? 4 : params.expectedHours;
  const requestedEnd = new Date(requestedStart.getTime() + windowHours * 60 * 60 * 1000);
  const bufferMs = BOOKING_BUFFER_MINUTES * 60 * 1000;
  const windowStartWithBuffer = new Date(requestedStart.getTime() - bufferMs);
  const windowEndWithBuffer = new Date(requestedEnd.getTime() + bufferMs);

  let appliedRadiusKm = baseRadiusKm;
  let expandedSearch = false;
  let nearby = await aggregateNearbyDrivers(params.lat, params.lng, baseRadiusKm * 1000);

  if (nearby.length === 0 && params.maxDistanceKm === undefined) {
    const fallbackRadiusKm = Math.max(baseRadiusKm * 3, 50);
    nearby = await aggregateNearbyDrivers(params.lat, params.lng, fallbackRadiusKm * 1000);
    if (nearby.length > 0) {
      expandedSearch = true;
      appliedRadiusKm = fallbackRadiusKm;
    }
  }

  if (nearby.length === 0) return [];

  const driverIds = nearby.map((d) => d.userId);
  const busyBookings = await BookingModel.find({
    driverId: { $in: driverIds },
    $or: [
      { status: { $in: ['STARTED', 'ENDED'] } },
      {
        status: { $in: ['CONFIRMED', 'ACCEPTED', 'STARTED', 'ENDED'] },
        startTime: { $lt: windowEndWithBuffer },
        expectedEndTime: { $gt: windowStartWithBuffer },
      },
    ],
  })
    .select('driverId')
    .lean();

  const busyDriverIds = new Set(busyBookings.map((b) => String(b.driverId)));
  let freeDrivers = nearby.filter((d) => !busyDriverIds.has(String(d.userId)));

  // If all drivers inside the primary radius are currently busy, expand radius as fallback
  if (freeDrivers.length === 0 && !expandedSearch && params.maxDistanceKm === undefined) {
    const fallbackRadiusKm = Math.max(baseRadiusKm * 3, 50);
    const expandedNearby = await aggregateNearbyDrivers(
      params.lat,
      params.lng,
      fallbackRadiusKm * 1000,
    );
    if (expandedNearby.length > nearby.length) {
      const expIds = expandedNearby.map((d) => d.userId);
      const expBusy = await BookingModel.find({
        driverId: { $in: expIds },
        $or: [
          { status: { $in: ['STARTED', 'ENDED'] } },
          {
            status: { $in: ['CONFIRMED', 'ACCEPTED', 'STARTED', 'ENDED'] },
            startTime: { $lt: windowEndWithBuffer },
            expectedEndTime: { $gt: windowStartWithBuffer },
          },
        ],
      })
        .select('driverId')
        .lean();
      const expBusyIds = new Set(expBusy.map((b) => String(b.driverId)));
      freeDrivers = expandedNearby.filter((d) => !expBusyIds.has(String(d.userId)));
      if (freeDrivers.length > 0) {
        expandedSearch = true;
        appliedRadiusKm = fallbackRadiusKm;
      }
    }
  }

  if (freeDrivers.length === 0) return [];

  const routeDistanceKm =
    params.dropLat !== undefined && params.dropLng !== undefined
      ? await resolveRouteDistanceKm(
          { lat: params.lat, lng: params.lng },
          { lat: params.dropLat, lng: params.dropLng },
        )
      : 0;

  let available: NearbyDriverResult[] = freeDrivers.map((d) => {
    const effectivePerKmPaise =
      d.perKmRatePaise && d.perKmRatePaise > 0
        ? Math.max(d.perKmRatePaise, settings.perKmRatePaise)
        : settings.perKmRatePaise;

    const pricing = calculateTripPricing({
      tripType: params.tripType,
      singleTripChargePaise: d.singleTripChargePaise,
      roundTripChargePaise: d.roundTripChargePaise,
      hourlyRatePaise: settings.hourlyRatePaise,
      driverHourlyRatePaise: d.hourlyRatePaise,
      minimumHours: settings.minimumHours,
      hours: params.expectedHours,
      distanceKm: routeDistanceKm,
      perKmRatePaise: effectivePerKmPaise,
      markupType: settings.markupType,
      markupValue: settings.markupValue,
      advancePercent: settings.advancePercent,
    });

    const coords = d.location?.coordinates;
    const approxLocation =
      coords && coords.length === 2
        ? {
            lat: Number(coords[1].toFixed(3)),
            lng: Number(coords[0].toFixed(3)),
          }
        : undefined;

    return {
      driverId: String(d.userId),
      name: d.user.name,
      photoPath: d.photoPath,
      ratingAvg: d.ratingAvg,
      ratingCount: d.ratingCount,
      distanceKm: Number((d.distanceMeters / 1000).toFixed(2)),
      tripType: params.tripType,
      billedHours: pricing.billedHours,
      routeDistanceKm,
      billableKm: pricing.billableKm,
      totalPaise: pricing.totalPaise,
      advancePaise: pricing.advancePaise,
      balancePaise: pricing.balancePaise,
      licenceVerified: true,
      area: d.address.area,
      city: d.address.city,
      ...(approxLocation ? { approxLocation } : {}),
      ...(expandedSearch ? { expandedSearch: true, appliedRadiusKm } : {}),
    };
  });

  if (params.maxTotalRupees !== undefined) {
    const maxPaise = params.maxTotalRupees * 100;
    available = available.filter((d) => d.totalPaise <= maxPaise);
  }
  if (params.minRating !== undefined) {
    available = available.filter((d) => d.ratingAvg >= params.minRating!);
  }

  if (available.length <= 1) return available;

  if (params.sortBy === 'nearest') {
    available.sort((a, b) => a.distanceKm - b.distanceKm);
  } else if (params.sortBy === 'cheapest') {
    available.sort((a, b) => a.totalPaise - b.totalPaise);
  } else {
    const minDist = Math.min(...available.map((d) => d.distanceKm));
    const maxDist = Math.max(...available.map((d) => d.distanceKm));
    const minPrice = Math.min(...available.map((d) => d.totalPaise));
    const maxPrice = Math.max(...available.map((d) => d.totalPaise));

    const score = (d: NearbyDriverResult) => {
      const normDist = maxDist === minDist ? 0 : (d.distanceKm - minDist) / (maxDist - minDist);
      const normPrice =
        maxPrice === minPrice ? 0 : (d.totalPaise - minPrice) / (maxPrice - minPrice);
      return 0.5 * normPrice + 0.5 * normDist;
    };

    available.sort((a, b) => score(a) - score(b));
  }

  return available;
}

export async function getPublicDriverDetailsForCustomer(driverId: string) {
  const [user, profile] = await Promise.all([
    UserModel.findOne({ _id: driverId, role: 'driver', isBlocked: false })
      .select('_id name createdAt')
      .lean(),
    DriverProfileModel.findOne({ userId: driverId, status: 'approved' })
      .select(
        'userId photoPath ratingAvg ratingCount isOnline licenceExpiry address.area address.city address.district singleTripChargePaise roundTripChargePaise createdAt',
      )
      .lean(),
  ]);

  if (!user || !profile) {
    throw new AppError('Driver not found', 404, 'NOT_FOUND');
  }

  const [settings, completedTripsCount, rawReviews] = await Promise.all([
    getPlatformSettings(),
    BookingModel.countDocuments({
      driverId,
      status: { $in: ['ENDED', 'PAID', 'SETTLED'] },
    }),
    ReviewModel.find({ driverId })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate<{ customerId: { name: string } | null }>('customerId', 'name')
      .lean(),
  ]);

  const singlePricing = calculateTripPricing({
    tripType: 'single',
    singleTripChargePaise: profile.singleTripChargePaise,
    roundTripChargePaise: profile.roundTripChargePaise,
    hourlyRatePaise: settings.hourlyRatePaise,
    minimumHours: settings.minimumHours,
    hours: settings.minimumHours,
    markupType: settings.markupType,
    markupValue: settings.markupValue,
    advancePercent: settings.advancePercent,
  });

  const roundPricing = calculateTripPricing({
    tripType: 'round',
    singleTripChargePaise: profile.singleTripChargePaise,
    roundTripChargePaise: profile.roundTripChargePaise,
    hourlyRatePaise: settings.hourlyRatePaise,
    minimumHours: settings.minimumHours,
    hours: settings.minimumHours,
    markupType: settings.markupType,
    markupValue: settings.markupValue,
    advancePercent: settings.advancePercent,
  });

  const hourlySamplePricing = calculateTripPricing({
    tripType: 'hourly',
    singleTripChargePaise: profile.singleTripChargePaise,
    roundTripChargePaise: profile.roundTripChargePaise,
    hourlyRatePaise: settings.hourlyRatePaise,
    minimumHours: settings.minimumHours,
    hours: settings.minimumHours,
    markupType: settings.markupType,
    markupValue: settings.markupValue,
    advancePercent: settings.advancePercent,
  });

  // Never expose driver's phone, exact street/house address, documents, or bank/UPI details pre-confirmation
  return {
    driverId: String(user._id),
    name: user.name,
    photoPath: profile.photoPath,
    ratingAvg: profile.ratingAvg,
    ratingCount: profile.ratingCount,
    completedTripsCount,
    area: profile.address.area,
    city: profile.address.city,
    district: profile.address.district,
    isOnline: profile.isOnline,
    licenceVerified: new Date(profile.licenceExpiry).getTime() > Date.now(),
    memberSince: profile.createdAt,
    singleTripTotalPaise: singlePricing.totalPaise,
    roundTripTotalPaise: roundPricing.totalPaise,
    hourlyMinTotalPaise: hourlySamplePricing.totalPaise,
    minimumHours: settings.minimumHours,
    advancePercent: settings.advancePercent,
    recentReviews: rawReviews.map((r) => ({
      _id: String(r._id),
      rating: r.rating,
      comment: r.comment ?? '',
      createdAt: r.createdAt,
      customerName: r.customerId?.name ?? 'Verified Customer',
    })),
  };
}
