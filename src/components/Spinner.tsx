import { Loader2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';

export function FullPageSpinner() {
  const { t } = useI18n();
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-brand-muted">
        <Loader2 className="size-5 animate-spin text-brand" aria-hidden />
        <span className="text-sm">{t('common.loading')}</span>
      </div>
    </div>
  );
}
