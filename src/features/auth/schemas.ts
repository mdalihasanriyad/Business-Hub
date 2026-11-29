import { z } from 'zod';
import type { TFn } from '../../i18n/I18nProvider';

const emailField = (t: TFn) =>
  z.string().trim().min(1, t('validation.required')).email(t('validation.emailInvalid'));

export const loginSchema = (t: TFn) =>
  z.object({ email: emailField(t), password: z.string().min(1, t('validation.required')) });

export const setupSchema = (t: TFn) => {
  const rules = t('validation.passwordRules');
  return z
    .object({
      setupToken: z.string().trim().min(1, t('validation.required')),
      name: z.string().trim().min(2, t('validation.nameMin')),
      email: emailField(t),
      password: z.string().min(12, rules).max(128, rules).regex(/[a-z]/, rules).regex(/[A-Z]/, rules).regex(/\d/, rules),
      confirmPassword: z.string().min(1, t('validation.required')),
    })
    .refine((d) => d.password === d.confirmPassword, {
      message: t('validation.passwordMismatch'),
      path: ['confirmPassword'],
    });
};

export type LoginValues = z.infer<ReturnType<typeof loginSchema>>;
export type SetupValues = z.infer<ReturnType<typeof setupSchema>>;
