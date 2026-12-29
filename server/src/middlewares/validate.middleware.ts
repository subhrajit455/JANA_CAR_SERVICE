import type { NextFunction, Request, Response } from 'express';
import type { ZodSchema } from 'zod';
import { AppError } from '../utils/response.util.js';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(
        new AppError(
          'Validation failed',
          400,
          'VALIDATION_ERROR',
          result.error.flatten().fieldErrors,
        ),
      );
      return;
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(
        new AppError(
          'Invalid query parameters',
          400,
          'VALIDATION_ERROR',
          result.error.flatten().fieldErrors,
        ),
      );
      return;
    }
    resQueryAssign(req, result.data);
    next();
  };
}

function resQueryAssign(req: Request, parsed: unknown): void {
  Object.assign(req.query, parsed);
}
