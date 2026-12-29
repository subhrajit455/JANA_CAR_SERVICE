import { z } from 'zod';

export const searchLocationsQuerySchema = z.object({
  q: z.string().trim().min(2, 'Query must be at least 2 characters').max(120),
});

export const reverseGeocodeQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});
