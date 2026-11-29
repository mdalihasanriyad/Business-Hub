import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Logo } from './Logo';

export function AuthShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const features = [t('login.f1'), t('login.f2'), t('login.f3')];
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-sky-100 via-sky-200 to-sky-300 p-12 text-brand-ink lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="absolute -right-24 -top-24 size-96 rounded-full bg-white/40 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 -left-16 size-96 rounded-full bg-sky-400/30 blur-3xl" />
        <div className="relative">
          <Logo />
        </div>
        <div className="relative max-w-md space-y-6">
          <h2 className="text-4xl font-bold leading-tight">{t('login.heroTitle')}</h2>
          <p className="text-base text-slate-700">{t('login.heroBody')}</p>
          <ul className="space-y-3">
            {features.map((f) => (
              <li key={f} className="flex items-center gap-3 text-sm font-medium">
                <span className="grid size-6 place-items-center rounded-full bg-white/80 text-sky-700">
                  <Check className="size-3.5" aria-hidden />
                </span>
                {f}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-600">© Baby Food Gallery</p>
      </aside>
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="lg:invisible">
            <Logo />
          </div>
          <LanguageSwitcher />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  );
}
