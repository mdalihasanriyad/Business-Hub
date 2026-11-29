import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const { t } = useI18n();
  const f = useFormat();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-brand-muted">{t('common.total', { total: f.num(total) })}</p>
      <div className="flex items-center gap-2">
        <button type="button" className="btn-ghost !p-2" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t('common.previous')}>
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <span className="min-w-20 text-center font-medium">{t('common.pageOf', { page: f.num(page), pages: f.num(pages) })}</span>
        <button type="button" className="btn-ghost !p-2" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t('common.next')}>
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
