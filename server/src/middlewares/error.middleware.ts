import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { AppError, sendError } from '../utils/response.util.js';

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): Response {
  if (err instanceof AppError) {
    return sendError(res, err.message, err.statusCode, err.code, err.details);
  }

  if (err instanceof multer.MulterError) {
    return sendError(res, err.message, 400, 'UPLOAD_ERROR');
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return sendError(res, 'Database validation error', 400, 'VALIDATION_ERROR', err.errors);
  }

  if (err instanceof mongoose.Error.CastError) {
    return sendError(res, 'Invalid resource ID format', 400, 'INVALID_ID');
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  ) {
    return sendError(res, 'Duplicate record already exists', 409, 'DUPLICATE_KEY');
  }

  console.error('Unhandled error:', err);
  return sendError(res, 'Internal server error', 500, 'INTERNAL_ERROR');
}
