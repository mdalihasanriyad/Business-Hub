import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, LogOut } from 'lucide-react';
import { z } from 'zod';
import { Field } from '../../components/Field';
import { useToast } from '../../components/Toast';
import { useI18n, type TFn } from '../../i18n/I18nProvider';
import { useChangePassword, useLogoutAll, useUpdateProfile } from '../../services/settings';
import { useAuth } from '../auth/AuthContext';

const nameSchema = (t: TFn) => z.object({ name: z.string().trim().min(2, t('validation.nameMin')).max(80, t('validation.tooLong')) });
const passwordSchema = (t: TFn) => {
  const rules = t('validation.passwordRules');
  return z
    .object({
      currentPassword: z.string().min(1, t('validation.required')),
      newPassword: z.string().min(12, rules).max(128, rules).regex(/[a-z]/, rules).regex(/[A-Z]/, rules).regex(/\d/, rules),
      confirm: z.string().min(1, t('validation.required')),
    })
    .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: t('validation.passwordMismatch') });
};

export function ProfilePanel() {
  const { t, te } = useI18n();
  const toast = useToast();
  const { user } = useAuth();
  const update = useUpdateProfile();
  const change = useChangePassword();
  const logoutAll = useLogoutAll();
  const nSchema = useMemo(() => nameSchema(t), [t]);
  const pSchema = useMemo(() => passwordSchema(t), [t]);
  const [nameError, setNameError] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  const nameForm = useForm<z.infer<ReturnType<typeof nameSchema>>>({ resolver: zodResolver(nSchema), defaultValues: { name: user?.name ?? '' } });
  const pwForm = useForm<z.infer<ReturnType<typeof passwordSchema>>>({ resolver: zodResolver(pSchema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });
  if (!user) return null;

  return (
    <div className="max-w-2xl space-y-5">
      <section className="card space-y-4 p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold">{t('settings.profile')}</h2>
          <p className="mt-1 text-sm text-brand-muted">{user.email} · {t(`role.${user.role}`)}</p>
        </div>
        <form
          noValidate
          className="space-y-4"
          onSubmit={nameForm.handleSubmit(async (v) => {
            setNameError(null);
            try { await update.mutateAsync(v.name); toast.success(t('settings.saved')); } catch (e) { setNameError(te(e)); }
          })}
        >
          <Field id="pp-name" label={t('setup.name')} error={nameForm.formState.errors.name?.message}><input id="pp-name" className="input" {...nameForm.register('name')} /></Field>
          {nameError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{nameError}</p>}
          <button type="submit" className="btn-primary" disabled={nameForm.formState.isSubmitting}>{nameForm.formState.isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}{t('common.save')}</button>
        </form>
      </section>

      <section className="card space-y-4 p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold">{t('settings.changePassword')}</h2>
          <p className="mt-1 text-sm text-brand-muted">{t('settings.changePasswordHint')}</p>
        </div>
        <form
          noValidate
          className="space-y-4"
          onSubmit={pwForm.handleSubmit(async (v) => {
            setPwError(null);
            try {
              await change.mutateAsync({ currentPassword: v.currentPassword, newPassword: v.newPassword });
              pwForm.reset();
              toast.success(t('settings.passwordChanged'));
            } catch (e) { setPwError(te(e)); }
          })}
        >
          <Field id="pw-cur" label={t('settings.f.currentPassword')} error={pwForm.formState.errors.currentPassword?.message}><input id="pw-cur" type="password" autoComplete="current-password" className="input" {...pwForm.register('currentPassword')} /></Field>
          <Field id="pw-new" label={t('settings.f.newPassword')} hint={t('setup.passwordHint')} error={pwForm.formState.errors.newPassword?.message}><input id="pw-new" type="password" autoComplete="new-password" className="input" {...pwForm.register('newPassword')} /></Field>
          <Field id="pw-conf" label={t('setup.confirm')} error={pwForm.formState.errors.confirm?.message}><input id="pw-conf" type="password" autoComplete="new-password" className="input" {...pwForm.register('confirm')} /></Field>
          {pwError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{pwError}</p>}
          <button type="submit" className="btn-primary" disabled={pwForm.formState.isSubmitting}>{pwForm.formState.isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}{t('settings.changePassword')}</button>
        </form>
      </section>

      <section className="card space-y-3 p-5 sm:p-6">
        <h2 className="text-lg font-semibold">{t('settings.sessions')}</h2>
        <p className="text-sm text-brand-muted">{t('settings.sessionsHint')}</p>
        <button type="button" className="btn-ghost border border-slate-200" disabled={logoutAll.isPending} onClick={() => logoutAll.mutate()}>
          <LogOut className="size-4" aria-hidden />
          {t('settings.logoutAll')}
        </button>
      </section>
    </div>
  );
}
