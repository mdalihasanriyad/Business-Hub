/**
 * Tiny external store for the configured currency symbol so formatters and translations can react to
 * Settings changes without prop drilling (see SettingsSync).
 */
let symbol = '৳';
const listeners = new Set<() => void>();

export const getCurrencySymbol = (): string => symbol;
export const subscribeCurrency = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export function setCurrencySymbol(s: string): void {
  if (s && s !== symbol) {
    symbol = s;
    listeners.forEach((l) => l());
  }
}
