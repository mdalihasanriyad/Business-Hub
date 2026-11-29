import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ListSkeleton } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { IntegrationsPanel } from '../features/settings/IntegrationsPanel';
import { ProfilePanel } from '../features/settings/ProfilePanel';
import { BusinessForm, DeliveryForm, RegionalForm, StockSettingsForm } from '../features/settings/SettingsForms';
import { UsersPanel } from '../features/settings/UsersPanel';
import { useI18n } from '../i18n/I18nProvider';
import { useSettings } from '../services/settings';

type Tab = 'business' | 'regional' | 'delivery' | 'stock' | 'integrations' | 'profile' | 'users';
const ADMIN_TABS: Tab[] = ['business', 'regional', 'delivery', 'stock', 'integrations', 'profile', 'users'];
const NEEDS_SETTINGS: Tab[] = ['business', 'regional', 'delivery', 'stock'];

export default function SettingsPage() {
  const { t, te } = useI18n();
  const { user } = useAuth();
  const settings = useSettings();
  const [sp] = useSearchParams();
  const tabs: Tab[] = user?.role === 'admin' ? ADMIN_TABS : ['profile'];
  const requested = sp.get('tab') as Tab | null; // e.g. coming back from Facebook's consent screen
  const [tab, setTab] = useState<Tab>(requested && tabs.includes(requested) ? requested : tabs[0]!);
  const loading = NEEDS_SETTINGS.includes(tab) && settings.isPending;
  const failed = NEEDS_SETTINGS.includes(tab) && settings.isError;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <h1 className="text-2xl font-bold">{t('settings.title')}</h1>
      <div role="tablist" aria-label={t('settings.title')} className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((k) => (
          <button key={k} role="tab" type="button" id={`stab-${k}`} aria-selected={tab === k} aria-controls={`spanel-${k}`} onClick={() => setTab(k)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${tab === k ? 'border-brand text-brand-ink' : 'border-transparent text-brand-muted hover:text-brand-ink'}`}>
            {t(`settings.tab.${k}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`spanel-${tab}`} aria-labelledby={`stab-${tab}`}>
        {/* forms mount only after settings have loaded, so they start from the saved values */}
        {loading ? <ListSkeleton rows={3} /> : failed ? (
          <p role="alert" className="text-sm text-red-700">{te(settings.error)}</p>
        ) : (
          <>
            {tab === 'business' && <BusinessForm />}
            {tab === 'regional' && <RegionalForm />}
            {tab === 'delivery' && <DeliveryForm />}
            {tab === 'stock' && <StockSettingsForm />}
            {tab === 'integrations' && <IntegrationsPanel />}
            {tab === 'profile' && <ProfilePanel />}
            {tab === 'users' && <UsersPanel />}
          </>
        )}
      </div>
    </div>
  );
}
