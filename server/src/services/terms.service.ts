import type { TermsAudience } from '../constants/enums.js';
import { AcceptanceModel } from '../models/acceptance.model.js';
import { TermsModel } from '../models/terms.model.js';
import { AppError } from '../utils/response.util.js';
import { recordAuditLog } from './audit.service.js';

export async function getActiveTerms(audience: TermsAudience) {
  const terms = await TermsModel.findOne({ audience, isActive: true })
    .sort({ version: -1 })
    .lean();
  if (!terms) {
    throw new AppError(`No active terms found for ${audience}`, 404, 'TERMS_NOT_FOUND');
  }
  return terms;
}

export async function listAllTerms() {
  return TermsModel.find().sort({ audience: 1, version: -1 }).lean();
}

export async function hasAcceptedCurrentTerms(
  userId: string,
  audience: TermsAudience,
): Promise<boolean> {
  const active = await TermsModel.findOne({ audience, isActive: true })
    .sort({ version: -1 })
    .lean();
  if (!active) return true;

  const acceptance = await AcceptanceModel.findOne({
    userId,
    audience,
    version: active.version,
  }).lean();
  return Boolean(acceptance);
}

export async function acceptCurrentTerms(
  userId: string,
  audience: TermsAudience,
  termsId?: string,
) {
  const active = termsId
    ? await TermsModel.findOne({ _id: termsId, audience, isActive: true }).lean()
    : await TermsModel.findOne({ audience, isActive: true }).sort({ version: -1 }).lean();

  if (!active) {
    throw new AppError('Active terms version not found', 404, 'TERMS_NOT_FOUND');
  }

  const acceptance = await AcceptanceModel.findOneAndUpdate(
    { userId, audience, version: active.version },
    {
      $setOnInsert: {
        userId,
        audience,
        termsId: active._id,
        version: active.version,
        acceptedAt: new Date(),
      },
    },
    { upsert: true, new: true },
  ).lean();

  return { acceptance, terms: active };
}

export async function publishNewTerms(params: {
  adminId: string;
  audience: TermsAudience;
  title: string;
  content: string;
}) {
  const latest = await TermsModel.findOne({ audience: params.audience })
    .sort({ version: -1 })
    .lean();
  const nextVersion = (latest?.version ?? 0) + 1;

  await TermsModel.updateMany(
    { audience: params.audience, isActive: true },
    { $set: { isActive: false } },
  );

  const created = await TermsModel.create({
    audience: params.audience,
    version: nextVersion,
    title: params.title,
    content: params.content,
    isActive: true,
    publishedBy: params.adminId,
    publishedAt: new Date(),
  });

  await recordAuditLog({
    adminId: params.adminId,
    action: 'PUBLISH_TERMS',
    targetType: 'terms',
    targetId: String(created._id),
    details: { audience: params.audience, version: nextVersion },
  });

  return created;
}
