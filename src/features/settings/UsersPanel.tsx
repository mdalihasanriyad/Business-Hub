import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Loader2, Pencil, Plus } from 'lucide-react';
import { z } from 'zod';
import { Field } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { Badge, EmptyState, ListSkeleton } from '../../components/ui';
import { useI18n, type TFn } from '../../i18n/I18nProvider';
import { useFormat } from '../../lib/format';
import { useResetPassword, useSaveUser, useUsers } from '../../services/settings';
import type { AppUser } from '../../types/settings';
import { useAuth } from '../auth/AuthContext';

const pw = (t: TFn) => {
  const rules = t('validation.passwordRules');
  return z.string().min(12, rules).max(128, rules).regex(/[a-z]/, rules).regex(/[A-Z]/, rules).regex(/\d/, rules);
};
const createSchema = (t: TFn) =>
  z.object({
    name: z.string().trim().min(2, t('validation.nameMin')).max(80, t('validation.tooLong')),
    email: z.string().trim().min(1, t('validation.required')).email(t('validation.emailInvalid')),
    password: pw(t),
    role: z.enum(['admin', 'staff']),
    isActive: z.boolean(),
  });
const editSchema = (t: TFn) =>
  z.object({ name: z.string().trim().min(2, t('validation.nameMin')).max(80, t('validation.tooLong')), role: z.enum(['admin', 'staff']), isActive: z.boolean() });
type CreateValues = z.infer<ReturnType<typeof createSchema>>;

function UserModal({ target, selfId, onClose }: { target?: AppUser; selfId: string; onClose: () => void }) {
  const { t, te } = useI18n();
  const toast = useToast();
  const save = useSaveUser();
  const isEdit = !!target;
  const isSelf = target?.id === selfId;
  const schema = useMemo(() => (isEdit ? editSchema(t) : createSchema(t)), [t, isEdit]);
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<CreateValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: { name: target?.name ?? '', email: target?.email ?? '', password: '', role: target?.role ?? 'staff', isActive: target?.isActive ?? true },
  });
  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      await save.mutateAsync({ id: target?.id, body: isEdit ? { name: v.name, role: v.role, isActive: v.isActive } : { name: v.name, email: v.email, password: v.password, role: v.role } });
      toast.success(t('settings.saved'));
      onClose();
    } catch (e) {
      setServerError(te(e));
    }
  });
  return (
    <Modal title={t(isEdit ? 'users.edit' : 'users.add')} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field id="um-name" label={t('setup.name')} error={errors.name?.message}><input id="um-name" data-autofocus className="input" {...register('name')} /></Field>
        {!isEdit && (
          <>
            <Field id="um-email" label={t('login.email')} error={errors.email?.message}><input id="um-email" type="email" autoComplete="off" className="input" {...register('email')} /></Field>
            <Field id="um-pw" label={t('users.tempPassword')} hint={t('setup.passwordHint')} error={errors.password?.message}><input id="um-pw" type="password" autoComplete="new-password" className="input" {...register('password')} /></Field>
          </>
        )}
        <Field id="um-role" label={t('users.role')} hint={isSelf ? t('users.selfHint') : undefined}>
          <select id="um-role" className="input" disabled={isSelf} {...register('role')}>
            <option value="staff">{t('role.staff')}</option>
            <option value="admin">{t('role.admin')}</option>
          </select>
        </Field>
        {isEdit && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-sky-600" disabled={isSelf} {...register('isActive')} />
            {t('users.active')}
          </label>
        )}
        {serverError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{serverError}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost border border-slate-200" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="btn-primary" disabled={isSubmitting}>{isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}{t('common.save')}</button>
        </div>
      </form>
    </Modal>
  );
}

function ResetModal({ target, onClose }: { target: AppUser; onClose: () => void }) {
  const { t, te } = useI18n();
  const toast = useToast();
  const reset = useResetPassword();
  const schema = useMemo(
    () => z.object({ password: pw(t), confirm: z.string().min(1, t('validation.required')) }).refine((v) => v.password === v.confirm, { path: ['confirm'], message: t('validation.passwordMismatch') }),
    [t],
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ password: string; confirm: string }>({ resolver: zodResolver(schema), defaultValues: { password: '', confirm: '' } });
  return (
    <Modal title={`${t('users.resetPassword')} — ${target.name}`} onClose={onClose}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (v) => {
          setServerError(null);
          try { await reset.mutateAsync({ id: target.id, password: v.password }); toast.success(t('users.passwordReset')); onClose(); } catch (e) { setServerError(te(e)); }
        })}
      >
        <p className="text-sm text-brand-muted">{t('users.resetHint')}</p>
        <Field id="rm-pw" label={t('settings.f.newPassword')} hint={t('setup.passwordHint')} error={errors.password?.message}><input id="rm-pw" data-autofocus type="password" autoComplete="new-password" className="input" {...register('password')} /></Field>
        <Field id="rm-conf" label={t('setup.confirm')} error={errors.confirm?.message}><input id="rm-conf" type="password" autoComplete="new-password" className="input" {...register('confirm')} /></Field>
        {serverError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{serverError}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost border border-slate-200" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="btn-primary" disabled={isSubmitting}>{isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}{t('common.save')}</button>
        </div>
      </form>
    </Modal>
  );
}

export function UsersPanel() {
  const { t, te } = useI18n();
  const f = useFormat();
  const { user: me } = useAuth();
  const q = useUsers();
  const [editing, setEditing] = useState<AppUser | 'new' | null>(null);
  const [resetting, setResetting] = useState<AppUser | null>(null);
  if (!me) return null;

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-brand-muted">{t('users.hint')}</p>
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden />{t('users.add')}</button>
      </div>
      {q.isPending ? <ListSkeleton rows={3} /> : q.isError ? <p role="alert" className="text-sm text-red-700">{te(q.error)}</p> : q.data.items.length === 0 ? <EmptyState text={t('common.noResults')} /> : (
        <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-sky-50/60 text-xs text-brand-muted">
              <tr>
                <th className="px-4 py-3 font-medium">{t('setup.name')}</th>
                <th className="px-4 py-3 font-medium">{t('users.role')}</th>
                <th className="px-4 py-3 font-medium">{t('common.status')}</th>
                <th className="px-4 py-3 font-medium">{t('users.lastLogin')}</th>
                <th className="px-4 py-3"><span className="sr-only">{t('common.actions')}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {q.data.items.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium">{u.name}{u.id === me.id && <span className="ml-2"><Badge tone="info">{t('users.you')}</Badge></span>}<span className="block text-xs font-normal text-brand-muted">{u.email}</span></td>
                  <td className="px-4 py-3"><Badge tone={u.role === 'admin' ? 'info' : 'neutral'}>{t(`role.${u.role}`)}</Badge></td>
                  <td className="px-4 py-3"><Badge tone={u.isActive ? 'good' : 'bad'}>{t(u.isActive ? 'status.active' : 'status.inactive')}</Badge></td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-brand-muted">{u.lastLoginAt ? f.dateTime(u.lastLoginAt) : '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button type="button" className="btn-ghost !p-2" aria-label={`${t('common.edit')}: ${u.name}`} onClick={() => setEditing(u)}><Pencil className="size-4" aria-hidden /></button>
                      {u.id !== me.id && <button type="button" className="btn-ghost !p-2" aria-label={`${t('users.resetPassword')}: ${u.name}`} onClick={() => setResetting(u)}><KeyRound className="size-4" aria-hidden /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && <UserModal target={editing === 'new' ? undefined : editing} selfId={me.id} onClose={() => setEditing(null)} />}
      {resetting && <ResetModal target={resetting} onClose={() => setResetting(null)} />}
    </div>
  );
}
