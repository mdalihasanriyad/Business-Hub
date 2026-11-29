export interface AppSettings {
  business: { name: string; address: string; phone: string; email: string; invoiceFooter: string };
  currency: { code: string; symbol: string };
  delivery: { insideDhaka: number; outsideDhaka: number }; // poisha
  stock: { defaultMinStock: number; expiryAlertDays: number };
  language: { default: 'bn' | 'en' };
}
export const DEFAULT_SETTINGS: AppSettings = {
  business: { name: 'Baby Food Gallery', address: '', phone: '', email: '', invoiceFooter: '' },
  currency: { code: 'BDT', symbol: '৳' },
  delivery: { insideDhaka: 7000, outsideDhaka: 12000 },
  stock: { defaultMinStock: 5, expiryAlertDays: 30 },
  language: { default: 'bn' },
};
export interface AppUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'staff';
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}
