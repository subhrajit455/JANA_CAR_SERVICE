import type { Request, Response } from 'express';
import { ENV } from '../config/env.js';
import type { TripType } from '../constants/enums.js';
import * as customerService from '../services/customer.service.js';
import { getPlatformSettings } from '../services/settings.service.js';
import { sendSuccess } from '../utils/response.util.js';

export async function getProfile(req: Request, res: Response): Promise<Response> {
  const data = await customerService.getCustomerOwnProfile(req.user!.userId);
  return sendSuccess(res, data);
}

export async function updateProfile(req: Request, res: Response): Promise<Response> {
  const data = await customerService.updateCustomerProfile(req.user!.userId, {
    ...req.body,
    photoPath: req.file?.filename,
  });
  return sendSuccess(res, data);
}

export async function listCars(req: Request, res: Response): Promise<Response> {
  const cars = await customerService.listCustomerCars(req.user!.userId);
  return sendSuccess(res, cars);
}

function extractUploadedCarPhotos(req: Request): string[] {
  const filesMap = req.files as Record<string, Express.Multer.File[]> | undefined;
  const fromFields = [
    ...(filesMap?.photos ?? []).map((f) => f.filename),
    ...(filesMap?.photo ?? []).map((f) => f.filename),
  ];
  if (fromFields.length > 0) return fromFields.slice(0, 3);
  if (req.file?.filename) return [req.file.filename];
  return [];
}

function parseExistingPhotoPaths(raw: unknown): string[] | undefined {
  if (typeof raw !== 'string') return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return undefined;
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return undefined;
  }
}

export async function createCar(req: Request, res: Response): Promise<Response> {
  const photoPaths = extractUploadedCarPhotos(req);
  const car = await customerService.createCustomerCar(req.user!.userId, {
    ...req.body,
    photoPath: photoPaths[0],
    photoPaths,
  });
  return sendSuccess(res, car, 201);
}

export async function updateCar(req: Request, res: Response): Promise<Response> {
  const uploadedPhotos = extractUploadedCarPhotos(req);
  const existingPhotoPaths = parseExistingPhotoPaths(req.body?.existingPhotoPaths);
  const car = await customerService.updateCustomerCar(
    req.user!.userId,
    String(req.params.carId),
    {
      ...req.body,
      uploadedPhotos,
      existingPhotoPaths,
    },
  );
  return sendSuccess(res, car);
}

export async function deleteCar(req: Request, res: Response): Promise<Response> {
  await customerService.deleteCustomerCar(req.user!.userId, String(req.params.carId));
  return sendSuccess(res, { deleted: true });
}

export async function listSavedPlaces(req: Request, res: Response): Promise<Response> {
  const places = await customerService.listSavedPlaces(req.user!.userId);
  return sendSuccess(res, places);
}

export async function createSavedPlace(req: Request, res: Response): Promise<Response> {
  const place = await customerService.createSavedPlace(req.user!.userId, req.body);
  return sendSuccess(res, place, 201);
}

export async function deleteSavedPlace(req: Request, res: Response): Promise<Response> {
  await customerService.deleteSavedPlace(req.user!.userId, String(req.params.placeId));
  return sendSuccess(res, { deleted: true });
}

export async function searchDrivers(req: Request, res: Response): Promise<Response> {
  const q = req.query as Record<string, unknown>;
  const drivers = await customerService.searchNearbyDrivers({
    lat: Number(q.lat),
    lng: Number(q.lng),
    dropLat: q.dropLat !== undefined ? Number(q.dropLat) : undefined,
    dropLng: q.dropLng !== undefined ? Number(q.dropLng) : undefined,
    tripType: (q.tripType as TripType) ?? 'hourly',
    startTime: String(q.startTime),
    expectedHours: Number(q.expectedHours ?? 2),
    sortBy: (q.sortBy as 'nearest' | 'cheapest' | 'best_match') ?? 'nearest',
    maxTotalRupees: q.maxTotalRupees ? Number(q.maxTotalRupees) : undefined,
    maxDistanceKm: q.maxDistanceKm ? Number(q.maxDistanceKm) : undefined,
    minRating: q.minRating ? Number(q.minRating) : undefined,
  });
  return sendSuccess(res, drivers);
}

export async function getDriverDetails(req: Request, res: Response): Promise<Response> {
  const details = await customerService.getPublicDriverDetailsForCustomer(String(req.params.driverId));
  return sendSuccess(res, details);
}

export async function getPublicSettings(_req: Request, res: Response): Promise<Response> {
  const settings = await getPlatformSettings();
  return sendSuccess(res, {
    hourlyRatePaise: settings.hourlyRatePaise,
    minimumHours: settings.minimumHours,
    extraHourRatePaise: settings.extraHourRatePaise,
    advancePercent: settings.advancePercent,
    searchRadiusKm: settings.searchRadiusKm,
    freeCancelHoursBeforePickup: settings.freeCancelHoursBeforePickup,
    paymentProvider: ENV.PAYMENT_PROVIDER,
  });
}
