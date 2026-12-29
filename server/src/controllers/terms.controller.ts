import type { Request, Response } from 'express';
import type { TermsAudience } from '../constants/enums.js';
import * as termsService from '../services/terms.service.js';
import { AppError, sendSuccess } from '../utils/response.util.js';

export async function getPublicTerms(req: Request, res: Response): Promise<Response> {
  const audience = String(req.params.audience);
  if (audience !== 'customer' && audience !== 'driver') {
    throw new AppError('Invalid terms audience', 400, 'INVALID_AUDIENCE');
  }
  const terms = await termsService.getActiveTerms(audience as TermsAudience);
  return sendSuccess(res, terms);
}

export async function getMyTermsStatus(req: Request, res: Response): Promise<Response> {
  const role = req.user!.role;
  if (role === 'admin') {
    return sendSuccess(res, { accepted: true, terms: null });
  }
  const audience: TermsAudience = role === 'driver' ? 'driver' : 'customer';
  const [terms, accepted] = await Promise.all([
    termsService.getActiveTerms(audience).catch(() => null),
    termsService.hasAcceptedCurrentTerms(req.user!.userId, audience),
  ]);
  return sendSuccess(res, { accepted, terms });
}

export async function acceptTerms(req: Request, res: Response): Promise<Response> {
  const role = req.user!.role;
  const audience: TermsAudience =
    role === 'driver' ? 'driver' : 'customer';
  const termsId = typeof req.body?.termsId === 'string' ? req.body.termsId : undefined;
  const result = await termsService.acceptCurrentTerms(req.user!.userId, audience, termsId);
  return sendSuccess(res, result);
}
