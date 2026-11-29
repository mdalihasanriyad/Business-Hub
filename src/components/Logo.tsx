import { Baby } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';

export function Logo({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-sky-300 to-brand text-brand-ink shadow-soft">
        <Baby className="size-5" aria-hidden />
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block text-sm font-semibold text-brand-ink">{t('app.name')}</span>
          <span className="block text-xs text-brand-muted">{t('app.hub')}</span>
        </span>
      )}
    </div>
  );
}
