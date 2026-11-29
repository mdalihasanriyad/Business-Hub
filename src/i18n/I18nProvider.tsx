import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ApiError } from '../lib/errors';
import { getCurrencySymbol, subscribeCurrency } from '../lib/currency';
import { translations, type Lang, type TKey } from './translations';

export type TFn = (key: TKey, params?: Record<string, string | number>) => string;

interface I18nValue {
  lang: Lang;
  /** The user's own choice: remembered in this browser. */
  setLang: (l: Lang) => void;
  /** The business default from Settings: applies only while the user has never chosen a language. */
  applyDefaultLang: (l: Lang) => void;
  t: TFn;
  /** Translate any thrown error into a user-facing message. */
  te: (err: unknown) => string;
}

const STORAGE_KEY = 'bfg_lang';
const I18nContext = createContext<I18nValue | null>(null);

function stored(): Lang | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'en' || v === 'bn' ? v : null;
  } catch {
    return null;
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => stored() ?? 'bn'); // Bengali is the default
  const symbol = useSyncExternalStore(subscribeCurrency, getCurrencySymbol);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* storage unavailable (private mode) — language just won't persist */
    }
  }, []);
  const applyDefaultLang = useCallback((l: Lang) => {
    if (stored() === null) setLangState(l);
  }, []);

  const value = useMemo<I18nValue>(() => {
    const dict = translations[lang];
    // Every translation that shows the default currency sign follows the configured symbol.
    const t: TFn = (key, params) => dict[key].replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? '')).replace(/৳/g, symbol);
    const te = (err: unknown) => {
      const code = err instanceof ApiError ? err.code : 'unknown';
      const withItem = code === 'insufficient_stock' && err instanceof ApiError && err.details?.product ? 'errors.insufficient_stock_for' : `errors.${code}`;
      const text = dict[withItem as TKey] ?? dict['errors.unknown'];
      return text.replace(/\{(\w+)\}/g, (_, k: string) => String((err as ApiError).details?.[k] ?? ''));
    };
    return { lang, setLang, applyDefaultLang, t, te };
  }, [lang, symbol, setLang, applyDefaultLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
