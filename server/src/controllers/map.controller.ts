import type { Request, Response } from 'express';
import * as mapService from '../services/map.service.js';
import { AppError, sendSuccess } from '../utils/response.util.js';

export async function autocomplete(req: Request, res: Response): Promise<Response> {
  const text = String(req.query.text ?? '');
  const role = req.query.role === 'destination' ? 'destination' : 'pickup';
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  const exact = req.query.exact === '1' || req.query.exact === 'true';

  const result = await mapService.autocompleteLocations({
    text,
    role,
    page,
    limit,
    exact,
  });
  return sendSuccess(res, result);
}

export async function reverseGeocode(req: Request, res: Response): Promise<Response> {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const result = await mapService.reverseGeocode(lat, lng);
  return sendSuccess(res, result);
}

export async function calculateRoute(req: Request, res: Response): Promise<Response> {
  const { pickup, destination } = req.body as {
    pickup: { lat: number; lng: number };
    destination: { lat: number; lng: number };
  };
  const route = await mapService.calculateDrivingRoute(pickup, destination);
  if (!route) {
    throw new AppError(
      'No driving route available between these locations.',
      404,
      'ROUTE_UNAVAILABLE',
    );
  }
  return sendSuccess(res, route);
}
