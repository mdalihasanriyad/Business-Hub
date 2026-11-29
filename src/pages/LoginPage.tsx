import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { Field } from '../components/Field';
import { useAuth } from '../features/auth/AuthContext';
import { loginSchema, type LoginValues } from '../features/auth/schemas';
import { useI18n } from '../i18n/I18nProvider';
import { api } from '../lib/api';

export default function LoginPage() {
  const { t, te } = useI18n();
  const { login } = useAuth();
  const [showPw, setShowPw] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const schema = useMemo(() => loginSchema(t), [t]);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  const setup = useQuery({
    queryKey: ['setup-status'],
    queryFn: () => api<{ needsSetup: boolean; setupEnabled: boolean }>('/auth/setup-status'),
  });

  // On success AuthContext stores the user and <GuestRoute> redirects to the intended page.
  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await login(values);
    } catch (e) {
      setServerError(te(e));
    }
  });

  return (
    <AuthShell>
      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-bold">{t('login.title')}</h1>
        <p className="text-sm text-brand-muted">{t('login.subtitle')}</p>
      </div>
      <form onSubmit={onSubmit} noValidate className="card space-y-5 p-6">
        <Field id="email" label={t('login.email')} error={errors.email?.message}>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input id="email" type="email" autoComplete="username" inputMode="email" className="input pl-10"
              aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} {...register('email')} />
          </div>
        </Field>
        <Field id="password" label={t('login.password')} error={errors.password?.message}>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input id="password" type={showPw ? 'text' : 'password'} autoComplete="current-password" className="input px-10"
              aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-error' : undefined} {...register('password')} />
            <button type="button" onClick={() => setShowPw((v) => !v)} aria-pressed={showPw}
              aria-label={showPw ? t('login.hidePassword') : t('login.showPassword')}
              className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-slate-500 hover:bg-sky-50">
              {showPw ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
        </Field>
        {serverError && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {serverError}
          </p>
        )}
        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {isSubmitting ? t('login.submitting') : t('login.submit')}
        </button>
      </form>
      {setup.data?.needsSetup && (
        <p className="mt-6 text-center text-sm">
          <Link to="/setup" className="font-medium text-sky-700 underline-offset-4 hover:underline">
            {t('login.firstTime')}
          </Link>
        </p>
      )}
    </AuthShell>
  );
}
