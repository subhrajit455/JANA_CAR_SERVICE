import type { UserRole } from '../constants/enums.js';

export interface AuthUser {
  userId: string;
  role: UserRole;
  email: string;
  name: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T | null;
  error: {
    message: string;
    code?: string;
    details?: unknown;
  } | null;
}

export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number]; // [lng, lat]
}
