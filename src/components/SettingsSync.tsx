import { useEffect } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { setCurrencySymbol } from '../lib/currency';
import { useSettings } from '../services/settings';

/** Pushes server settings into the app: currency symbol everywhere, and the default language for first-time browsers. */
export function SettingsSync() {
  const { applyDefaultLang } = useI18n();
  const { data } = useSettings();
  useEffect(() => {
    if (!data) return;
    setCurrencySymbol(data.currency.symbol);
    applyDefaultLang(data.language.default);
  }, [data, applyDefaultLang]);
  return null;
}
