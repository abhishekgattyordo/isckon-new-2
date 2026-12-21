import { requireDatabase, handlePrismaError } from '../prisma';
import { SystemSettings } from '../../types';

export async function getSettings(): Promise<SystemSettings | null> {
  try {
    const db = requireDatabase();
    const dbSetting = await db.systemSetting.findFirst();
    if (!dbSetting) {
      return null;
    }

    return {
      logoUrl: dbSetting.logoUrl || '',
      orgName: dbSetting.orgName,
      appTitle: dbSetting.appTitle,
      brandingColor: dbSetting.brandingColor,
      currencySymbol: dbSetting.currencySymbol,
      taxId: dbSetting.taxId || '',
      address: dbSetting.address || '',
      phone: dbSetting.phone || '',
      email: dbSetting.email || '',
    };
  } catch (error) {
    handlePrismaError('getSettings', error);
  }
}

export async function updateSettings(settingsData: Partial<SystemSettings>): Promise<SystemSettings> {
  try {
    const db = requireDatabase();
    const existing = await getSettings();

    const updated: SystemSettings = {
      orgName: settingsData.orgName ?? existing?.orgName ?? 'ISKCON Foundation',
      appTitle: settingsData.appTitle ?? existing?.appTitle ?? 'ISKCON Retail ERP',
      brandingColor: settingsData.brandingColor ?? existing?.brandingColor ?? '#D97706',
      currencySymbol: settingsData.currencySymbol ?? existing?.currencySymbol ?? '₹',
      taxId: settingsData.taxId ?? existing?.taxId ?? '',
      address: settingsData.address ?? existing?.address ?? '',
      phone: settingsData.phone ?? existing?.phone ?? '',
      email: settingsData.email ?? existing?.email ?? '',
      logoUrl: settingsData.logoUrl ?? existing?.logoUrl ?? '',
    };

    const saved = await db.systemSetting.upsert({
      where: { id: 'settings' },
      update: {
        logoUrl: updated.logoUrl,
        orgName: updated.orgName,
        appTitle: updated.appTitle,
        brandingColor: updated.brandingColor,
        currencySymbol: updated.currencySymbol,
        taxId: updated.taxId,
        address: updated.address,
        phone: updated.phone,
        email: updated.email,
      },
      create: {
        id: 'settings',
        logoUrl: updated.logoUrl,
        orgName: updated.orgName,
        appTitle: updated.appTitle,
        brandingColor: updated.brandingColor,
        currencySymbol: updated.currencySymbol,
        taxId: updated.taxId,
        address: updated.address,
        phone: updated.phone,
        email: updated.email,
      },
    });

    return {
      logoUrl: saved.logoUrl || '',
      orgName: saved.orgName,
      appTitle: saved.appTitle,
      brandingColor: saved.brandingColor,
      currencySymbol: saved.currencySymbol,
      taxId: saved.taxId || '',
      address: saved.address || '',
      phone: saved.phone || '',
      email: saved.email || '',
    };
  } catch (error) {
    handlePrismaError('updateSettings', error);
  }
}
