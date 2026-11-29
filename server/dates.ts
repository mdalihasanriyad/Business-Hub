const DAY = 86_400_000;
const DHAKA_OFFSET = 6 * 3_600_000; // Asia/Dhaka is UTC+6 with no DST

/** Today's calendar date in Dhaka, as a Date at UTC midnight (the form expiry dates are stored in). */
export function todayDhaka(): Date {
  const d = new Date(Date.now() + DHAKA_OFFSET);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
export const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * DAY);
export const isoDay = (d: Date): string => d.toISOString().slice(0, 10);
export const daysBetween = (from: Date, to: Date): number => Math.round((to.getTime() - from.getTime()) / DAY);
/** Instant at which a Dhaka calendar day (given as UTC-midnight date) starts. */
export const dhakaDayStart = (d: Date): Date => new Date(d.getTime() - DHAKA_OFFSET);
