import { useI18n } from '../i18n/I18nProvider';

export function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n();
  return (
    <div role="group" aria-label={t('common.language')} className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-semibold">
      {(['bn', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={`rounded-[10px] px-3 py-1.5 transition ${lang === l ? 'bg-brand text-brand-ink' : 'text-slate-500 hover:text-brand-ink'}`}
        >
          {l === 'bn' ? 'বাংলা' : 'EN'}
        </button>
      ))}
    </div>
  );
}
