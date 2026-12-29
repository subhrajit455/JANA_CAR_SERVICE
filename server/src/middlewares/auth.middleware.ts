import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env.js';
import type { UserRole } from '../constants/enums.js';
import { UserModel } from '../models/user.model.js';
import type { AuthUser } from '../types/common.types.js';
import { AppError } from '../utils/response.util.js';

export const AUTH_COOKIE_NAME = 'jcs_token';

interface JwtPayload {
  userId: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const token = cookieToken || bearerToken;

    if (!token) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }

    const decoded = jwt.verify(token, ENV.JWT_SECRET) as JwtPayload;
    const user = await UserModel.findById(decoded.userId).lean();

    if (!user) {
      throw new AppError('User account not found', 401, 'UNAUTHORIZED');
    }

    if (user.isBlocked) {
      throw new AppError('Your account has been blocked by admin', 403, 'ACCOUNT_BLOCKED');
    }

    req.user = {
      userId: String(user._id),
      role: user.role,
      email: user.email,
      name: user.name,
    };

    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError('Invalid or expired session', 401, 'UNAUTHORIZED'));
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError('Forbidden: insufficient permissions', 403, 'FORBIDDEN'));
      return;
    }
    next();
  };
}
