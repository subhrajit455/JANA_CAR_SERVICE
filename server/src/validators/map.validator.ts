import { z } from 'zod';

export const autocompleteQuerySchema = z.object({
  text: z.string().trim().min(1, 'Search text is required').max(160),
  role: z.enum(['pickup', 'destination']).optional().default('pickup'),
  page: z.coerce.number().int().min(1).max(20).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  exact: z.enum(['0', '1', 'true', 'false']).optional(),
});

export const mapReverseGeocodeQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

const coordinatePointSchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

export const mapRouteBodySchema = z.object({
  pickup: coordinatePointSchema,
  destination: coordinatePointSchema,
});
