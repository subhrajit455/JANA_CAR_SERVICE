import type { Request, Response } from 'express';
import type { TripType } from '../constants/enums.js';
import * as customerService from '../services/customer.service.js';
import { getPlatformSettings } from '../services/settings.service.js';
import { sendSuccess } from '../utils/response.util.js';

export async function getProfile(req: Request, res: Response): Promise<Response> {
  const data = await customerService.getCustomerOwnProfile(req.user!.userId);
  return sendSuccess(res, data);
}

export async function updateProfile(req: Request, res: Response): Promise<Response> {
  const data = await customerService.updateCustomerProfile(req.user!.userId, req.body);
  return sendSuccess(res, data);
}

export async function listCars(req: Request, res: Response): Promise<Response> {
  const cars = await customerService.listCustomerCars(req.user!.userId);
  return sendSuccess(res, cars);
}

export async function createCar(req: Request, res: Response): Promise<Response> {
  const photoPath = req.file?.filename;
  const car = await customerService.createCustomerCar(req.user!.userId, {
    ...req.body,
    photoPath,
  });
  return sendSuccess(res, car, 201);
}

export async function updateCar(req: Request, res: Response): Promise<Response> {
  const photoPath = req.file?.filename;
  const car = await customerService.updateCustomerCar(
    req.user!.userId,
    String(req.params.carId),
    {
      ...req.body,
      photoPath,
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
    tripType: (q.tripType as TripType) ?? 'hourly',
    startTime: String(q.startTime),
    expectedHours: Number(q.expectedHours ?? 2),
    sortBy: (q.sortBy as 'nearest' | 'cheapest' | 'best_match') ?? 'best_match',
    maxTotalRupees: q.maxTotalRupees ? Number(q.maxTotalRupees) : undefined,
    maxDistanceKm: q.maxDistanceKm ? Number(q.maxDistanceKm) : undefined,
    minRating: q.minRating ? Number(q.minRating) : undefined,
  });
  return sendSuccess(res, drivers);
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
  });
}
