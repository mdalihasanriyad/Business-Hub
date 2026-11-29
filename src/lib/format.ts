import { useMemo, useSyncExternalStore } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { getCurrencySymbol, subscribeCurrency } from './currency';

const DAY = 86_400_000;

/** Today's date in Dhaka as YYYY-MM-DD. */
export const todayIso = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

export function daysUntil(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const [ty, tm, td] = todayIso().split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / DAY);
}

/** YYYY-MM-DD shifted by a number of days. */
export function shiftIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY).toISOString().slice(0, 10);
}

export function useFormat() {
  const { lang } = useI18n();
  const symbol = useSyncExternalStore(subscribeCurrency, getCurrencySymbol);
  return useMemo(() => {
    const loc = lang === 'bn' ? 'bn-BD' : 'en-GB';
    const num = new Intl.NumberFormat(loc);
    const amount = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const day = new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeZone: 'UTC' });
    const dt = new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
    const mon = new Intl.DateTimeFormat(loc, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const short = new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', timeZone: 'UTC' });
    return {
      num: (n: number) => num.format(n),
      /** Poisha → "<symbol>1,234.50" using the currency symbol from Settings. */
      money: (poisha: number) => `${poisha < 0 ? '−' : ''}${symbol}${amount.format(Math.abs(poisha) / 100)}`,
      day: (iso: string) => day.format(new Date(`${iso}T00:00:00Z`)),
      shortDay: (iso: string) => short.format(new Date(`${iso}T00:00:00Z`)),
      month: (ym: string) => mon.format(new Date(`${ym}-01T00:00:00Z`)),
      dateTime: (iso: string) => dt.format(new Date(iso)),
    };
  }, [lang, symbol]);
}

/** <input type="datetime-local"> values are Dhaka wall-clock time (the business works in Asia/Dhaka, UTC+6, no DST). */
export const fromDhakaLocalInput = (v: string): string => new Date(`${v}:00+06:00`).toISOString();
export const toDhakaLocalInput = (iso: string): string => new Date(new Date(iso).getTime() + 6 * 3_600_000).toISOString().slice(0, 16);
