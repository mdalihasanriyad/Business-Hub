import { Link } from 'react-router-dom';
import { Compass, ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import type { TKey } from '../i18n/translations';

function StatusPage({ icon, title, body }: { icon: ReactNode; title: TKey; body: TKey }) {
  const { t } = useI18n();
  return (
    <div className="grid min-h-[70dvh] place-items-center p-6 text-center">
      <div className="max-w-sm space-y-4">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-sky-100 text-sky-700">{icon}</div>
        <h1 className="text-xl font-semibold">{t(title)}</h1>
        <p className="text-sm text-brand-muted">{t(body)}</p>
        <Link to="/" className="btn-primary">
          {t('common.backHome')}
        </Link>
      </div>
    </div>
  );
}

export const ForbiddenPage = () => (
  <StatusPage icon={<ShieldAlert className="size-6" aria-hidden />} title="forbidden.title" body="forbidden.body" />
);
export const NotFoundPage = () => (
  <StatusPage icon={<Compass className="size-6" aria-hidden />} title="notFound.title" body="notFound.body" />
);
