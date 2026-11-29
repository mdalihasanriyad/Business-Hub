import { useMemo, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { z } from 'zod';
import { Field } from '../../components/Field';
import { useToast } from '../../components/Toast';
import { useI18n, type TFn } from '../../i18n/I18nProvider';
import { fromPoisha, toPoisha } from '../../lib/money';
import { useSaveSettings, useSettingsValue } from '../../services/settings';

function SaveBar({ busy, error }: { busy: boolean; error: string | null }) {
  const { t } = useI18n();
  return (
    <>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
      <button type="submit" className="btn-primary" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {t(busy ? 'common.saving' : 'common.save')}
      </button>
    </>
  );
}
const Section = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <section className="card max-w-2xl space-y-4 p-5 sm:p-6">
    <div>
      <h2 className="text-lg font-semibold">{title}</h2>
      {hint && <p className="mt-1 text-sm text-brand-muted">{hint}</p>}
    </div>
    {children}
  </section>
);

/** One small form per Settings section; each saves only its own section. */
function useSection() {
  const { t, te } = useI18n();
  const toast = useToast();
  const save = useSaveSettings();
  const [error, setError] = useState<string | null>(null);
  const run = async (body: Parameters<typeof save.mutateAsync>[0]) => {
    setError(null);
    try {
      await save.mutateAsync(body);
      toast.success(t('settings.saved'));
    } catch (e) {
      setError(te(e));
    }
  };
  return { run, error };
}

const businessSchema = (t: TFn) =>
  z.object({
    name: z.string().trim().min(2, t('validation.nameMin')).max(120, t('validation.tooLong')),
    address: z.string().trim().max(500, t('validation.tooLong')),
    phone: z.string().trim().max(40, t('validation.tooLong')),
    email: z.string().trim().refine((s) => s === '' || /^\S+@\S+\.\S+$/.test(s), t('validation.emailInvalid')),
    invoiceFooter: z.string().trim().max(300, t('validation.tooLong')),
  });
type BusinessValues = z.infer<ReturnType<typeof businessSchema>>;

export function BusinessForm() {
  const { t } = useI18n();
  const { business } = useSettingsValue();
  const { run, error } = useSection();
  const schema = useMemo(() => businessSchema(t), [t]);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<BusinessValues>({ resolver: zodResolver(schema), defaultValues: business });
  return (
    <form onSubmit={handleSubmit((v) => run({ business: v }))} noValidate>
      <Section title={t('settings.business')} hint={t('settings.businessHint')}>
        <Field id="sb-name" label={t('settings.f.businessName')} error={errors.name?.message}><input id="sb-name" className="input" {...register('name')} /></Field>
        <Field id="sb-address" label={t('customers.f.address')} error={errors.address?.message}><textarea id="sb-address" rows={2} className="input" {...register('address')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="sb-phone" label={t('suppliers.f.phone')} error={errors.phone?.message}><input id="sb-phone" className="input" {...register('phone')} /></Field>
          <Field id="sb-email" label={t('customers.f.email')} error={errors.email?.message}><input id="sb-email" type="email" className="input" {...register('email')} /></Field>
        </div>
        <Field id="sb-footer" label={t('settings.f.invoiceFooter')} hint={t('settings.f.invoiceFooterHint')} error={errors.invoiceFooter?.message}><input id="sb-footer" className="input" {...register('invoiceFooter')} /></Field>
        <SaveBar busy={isSubmitting} error={error} />
      </Section>
    </form>
  );
}

const regionalSchema = (t: TFn) =>
  z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, t('validation.currencyCode')),
    symbol: z.string().trim().min(1, t('validation.required')).max(4, t('validation.tooLong')),
    language: z.enum(['bn', 'en']),
  });
type RegionalValues = z.infer<ReturnType<typeof regionalSchema>>;

export function RegionalForm() {
  const { t } = useI18n();
  const { currency, language } = useSettingsValue();
  const { run, error } = useSection();
  const schema = useMemo(() => regionalSchema(t), [t]);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegionalValues>({
    resolver: zodResolver(schema),
    defaultValues: { code: currency.code, symbol: currency.symbol, language: language.default },
  });
  return (
    <form onSubmit={handleSubmit((v) => run({ currency: { code: v.code, symbol: v.symbol }, language: { default: v.language } }))} noValidate>
      <Section title={t('settings.regional')} hint={t('settings.regionalHint')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="sr-code" label={t('settings.f.currencyCode')} error={errors.code?.message}><input id="sr-code" className="input uppercase" maxLength={3} {...register('code')} /></Field>
          <Field id="sr-symbol" label={t('settings.f.currencySymbol')} error={errors.symbol?.message}><input id="sr-symbol" className="input" maxLength={4} {...register('symbol')} /></Field>
        </div>
        <Field id="sr-lang" label={t('settings.f.defaultLanguage')} hint={t('settings.f.defaultLanguageHint')}>
          <select id="sr-lang" className="input" {...register('language')}><option value="bn">বাংলা</option><option value="en">English</option></select>
        </Field>
        <SaveBar busy={isSubmitting} error={error} />
      </Section>
    </form>
  );
}

const priceStr = (t: TFn) => z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, t('validation.priceInvalid'));
const deliverySchema = (t: TFn) => z.object({ inside: priceStr(t), outside: priceStr(t) });
type DeliveryValues = z.infer<ReturnType<typeof deliverySchema>>;

export function DeliveryForm() {
  const { t } = useI18n();
  const { delivery } = useSettingsValue();
  const { run, error } = useSection();
  const schema = useMemo(() => deliverySchema(t), [t]);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<DeliveryValues>({
    resolver: zodResolver(schema),
    defaultValues: { inside: fromPoisha(delivery.insideDhaka), outside: fromPoisha(delivery.outsideDhaka) },
  });
  return (
    <form onSubmit={handleSubmit((v) => run({ delivery: { insideDhaka: toPoisha(v.inside), outsideDhaka: toPoisha(v.outside) } }))} noValidate>
      <Section title={t('settings.delivery')} hint={t('settings.deliveryHint')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="sd-in" label={t('settings.f.insideDhaka')} error={errors.inside?.message}><input id="sd-in" inputMode="decimal" className="input" {...register('inside')} /></Field>
          <Field id="sd-out" label={t('settings.f.outsideDhaka')} error={errors.outside?.message}><input id="sd-out" inputMode="decimal" className="input" {...register('outside')} /></Field>
        </div>
        <SaveBar busy={isSubmitting} error={error} />
      </Section>
    </form>
  );
}

const stockSchema = (t: TFn) =>
  z.object({
    minStock: z.string().trim().regex(/^\d{1,7}$/, t('validation.wholeNumber')),
    expiryDays: z.string().trim().regex(/^\d{1,3}$/, t('validation.wholeNumber')).refine((s) => Number(s) >= 1 && Number(s) <= 365, t('validation.days365')),
  });
type StockValues = z.infer<ReturnType<typeof stockSchema>>;

export function StockSettingsForm() {
  const { t } = useI18n();
  const { stock } = useSettingsValue();
  const { run, error } = useSection();
  const schema = useMemo(() => stockSchema(t), [t]);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<StockValues>({
    resolver: zodResolver(schema),
    defaultValues: { minStock: String(stock.defaultMinStock), expiryDays: String(stock.expiryAlertDays) },
  });
  return (
    <form onSubmit={handleSubmit((v) => run({ stock: { defaultMinStock: Number(v.minStock), expiryAlertDays: Number(v.expiryDays) } }))} noValidate>
      <Section title={t('settings.stock')} hint={t('settings.stockHint')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="ss-min" label={t('settings.f.defaultMinStock')} hint={t('settings.f.defaultMinStockHint')} error={errors.minStock?.message}><input id="ss-min" inputMode="numeric" className="input" {...register('minStock')} /></Field>
          <Field id="ss-days" label={t('settings.f.expiryDays')} hint={t('settings.f.expiryDaysHint')} error={errors.expiryDays?.message}><input id="ss-days" inputMode="numeric" className="input" {...register('expiryDays')} /></Field>
        </div>
        <SaveBar busy={isSubmitting} error={error} />
      </Section>
    </form>
  );
}
