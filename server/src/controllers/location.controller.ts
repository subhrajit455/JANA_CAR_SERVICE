import type { Request, Response } from 'express';
import * as locationService from '../services/location.service.js';
import { sendSuccess } from '../utils/response.util.js';

export async function searchLocations(req: Request, res: Response): Promise<Response> {
  const q = String(req.query.q ?? '');
  const results = await locationService.searchLocations(q);
  return sendSuccess(res, results);
}

export async function reverseGeocode(req: Request, res: Response): Promise<Response> {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const result = await locationService.reverseGeocodeLocation(lat, lng);
  return sendSuccess(res, result);
}
