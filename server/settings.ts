import type { Db } from 'mongodb';
import { C, type SettingsDoc } from './db';

export const DEFAULT_SETTINGS = {
  business: { name: 'Baby Food Gallery', address: '', phone: '', email: '', invoiceFooter: '' },
  currency: { code: 'BDT', symbol: '৳' },
  delivery: { insideDhaka: 7000, outsideDhaka: 12000 }, // poisha: 70 / 120 BDT
  stock: { defaultMinStock: 5, expiryAlertDays: 30 },
  language: { default: 'bn' as 'bn' | 'en' },
};
export type AppSettings = typeof DEFAULT_SETTINGS;

export async function getSettings(db: Db): Promise<AppSettings> {
  const d = await db.collection<SettingsDoc>(C.settings).findOne({ _id: 'app' });
  return {
    business: { ...DEFAULT_SETTINGS.business, ...d?.business },
    currency: { ...DEFAULT_SETTINGS.currency, ...d?.currency },
    delivery: { ...DEFAULT_SETTINGS.delivery, ...d?.delivery },
    stock: { ...DEFAULT_SETTINGS.stock, ...d?.stock },
    language: { ...DEFAULT_SETTINGS.language, ...d?.language },
  };
}
