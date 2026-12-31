import { SettingsModel, type ISettings } from '../models/settings.model.js';
import { recordAuditLog } from './audit.service.js';

export async function getPlatformSettings(): Promise<ISettings> {
  let settings = await SettingsModel.findOne({ key: 'platform' });
  if (!settings) {
    settings = await SettingsModel.create({
      key: 'platform',
      markupType: 'fixed',
      markupValue: 20000,
      hourlyRatePaise: 25000,
      minimumHours: 2,
      extraHourRatePaise: 30000,
      perKmRatePaise: 0,
      advancePercent: 20,
      driverResponseMinutes: 10,
      freeCancelHoursBeforePickup: 2,
      searchRadiusKm: 15,
      adminUpiId: 'janacarservice@okaxis',
      adminUpiName: 'Jana Car Service',
    });
  }
  return settings;
}

export async function updatePlatformSettings(
  adminId: string,
  updates: Partial<
    Pick<
      ISettings,
      | 'markupType'
      | 'markupValue'
      | 'hourlyRatePaise'
      | 'minimumHours'
      | 'extraHourRatePaise'
      | 'perKmRatePaise'
      | 'advancePercent'
      | 'driverResponseMinutes'
      | 'freeCancelHoursBeforePickup'
      | 'searchRadiusKm'
      | 'adminUpiId'
      | 'adminUpiName'
    >
  >,
): Promise<ISettings> {
  const settings = await getPlatformSettings();
  Object.assign(settings, updates);
  await settings.save();

  await recordAuditLog({
    adminId,
    action: 'UPDATE_SETTINGS',
    targetType: 'settings',
    targetId: String(settings._id),
    details: updates,
  });

  return settings;
}
