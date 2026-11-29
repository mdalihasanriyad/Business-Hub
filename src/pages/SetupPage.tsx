import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { Field } from '../components/Field';
import { FullPageSpinner } from '../components/Spinner';
import { useAuth } from '../features/auth/AuthContext';
import { setupSchema, type SetupValues } from '../features/auth/schemas';
import { useI18n } from '../i18n/I18nProvider';
import { api } from '../lib/api';

export default function SetupPage() {
  const { t, te } = useI18n();
  const { setup } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const schema = useMemo(() => setupSchema(t), [t]);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetupValues>({
    resolver: zodResolver(schema),
    defaultValues: { setupToken: '', name: '', email: '', password: '', confirmPassword: '' },
  });

  const status = useQuery({
    queryKey: ['setup-status'],
    queryFn: () => api<{ needsSetup: boolean; setupEnabled: boolean }>('/auth/setup-status'),
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await setup(values);
    } catch (e) {
      setServerError(te(e));
    }
  });

  if (status.isPending) return <FullPageSpinner />;

  const notice = status.isError ? te(status.error) : !status.data.needsSetup ? t('setup.completed') : !status.data.setupEnabled ? t('setup.disabled') : null;

  const input = (id: keyof SetupValues, label: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <Field id={id} label={label} error={errors[id]?.message} hint={hint}>
      <input id={id} className="input" aria-invalid={!!errors[id]}
        aria-describedby={errors[id] ? `${id}-error` : hint ? `${id}-hint` : undefined} {...props} {...register(id)} />
    </Field>
  );

  return (
    <AuthShell>
      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-bold">{t('setup.title')}</h1>
        <p className="text-sm text-brand-muted">{t('setup.subtitle')}</p>
      </div>
      {notice ? (
        <div className="card space-y-4 p-6">
          <p role="alert" className="text-sm font-medium">{notice}</p>
          <Link to="/login" className="btn-primary w-full">{t('setup.backToLogin')}</Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="card space-y-5 p-6">
          {input('setupToken', t('setup.token'), { type: 'password', autoComplete: 'off' }, t('setup.tokenHint'))}
          {input('name', t('setup.name'), { type: 'text', autoComplete: 'name' })}
          {input('email', t('login.email'), { type: 'email', autoComplete: 'username', inputMode: 'email' })}
          {input('password', t('login.password'), { type: 'password', autoComplete: 'new-password' }, t('setup.passwordHint'))}
          {input('confirmPassword', t('setup.confirm'), { type: 'password', autoComplete: 'new-password' })}
          {serverError && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{serverError}</p>
          )}
          <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {isSubmitting ? t('setup.submitting') : t('setup.submit')}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
