import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Copy, Facebook, Instagram, Link2, Loader2, RefreshCw, Unplug } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { Badge, EmptyState, ListSkeleton } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import { daysUntil, useFormat } from '../../lib/format';
import { useMetaCheck, useMetaConnect, useMetaDisconnect, useMetaDisconnectAll, useMetaStatus, useMetaSync } from '../../services/meta';
import type { MetaAsset } from '../../types/meta';

function CopyField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('meta.copied'));
    } catch {
      toast.error(t('meta.copyFailed'));
    }
  };
  return (
    <div>
      <label className="block text-xs font-medium text-brand-muted" htmlFor={`cf-${label}`}>{label}</label>
      <div className="mt-1 flex gap-2">
        <input id={`cf-${label}`} readOnly className="input font-mono text-xs" value={value} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn-ghost border border-slate-200" onClick={() => void copy()} aria-label={`${t('meta.copy')}: ${label}`}><Copy className="size-4" aria-hidden /></button>
      </div>
      {hint && <p className="mt-1 text-xs text-brand-muted">{hint}</p>}
    </div>
  );
}

function Avatar({ url, kind }: { url: string | null; kind: 'page' | 'instagram' }) {
  const Icon = kind === 'page' ? Facebook : Instagram;
  return url ? (
    <img src={url} alt="" referrerPolicy="no-referrer" className="size-11 shrink-0 rounded-full border border-slate-100 object-cover" />
  ) : (
    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sky-50 text-sky-600"><Icon className="size-5" aria-hidden /></span>
  );
}

export function IntegrationsPanel() {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const q = useMetaStatus();
  const connect = useMetaConnect();
  const sync = useMetaSync();
  const check = useMetaCheck();
  const disconnect = useMetaDisconnect();
  const disconnectAll = useMetaDisconnectAll();
  const [removing, setRemoving] = useState<MetaAsset | 'all' | null>(null);
  const [checking, setChecking] = useState<string | null>(null);

  // Facebook sends the browser back here with ?meta=connected|error&reason=…
  useEffect(() => {
    const result = sp.get('meta');
    if (!result) return;
    if (result === 'connected') toast.success(t('meta.connectedOk'));
    else toast.error(t(`meta.reason.${(sp.get('reason') ?? 'exchange') as 'exchange'}`));
    setSp({ tab: 'integrations' }, { replace: true });
  }, [sp, setSp, t, toast]);

  const startConnect = async () => {
    try {
      const r = await connect.mutateAsync();
      window.location.assign(r.url); // leaves the app for Facebook's consent screen
    } catch (e) {
      toast.error(te(e));
    }
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error(te(e));
    }
  };

  if (q.isPending) return <ListSkeleton rows={3} />;
  if (q.isError) return <p role="alert" className="text-sm text-red-700">{te(q.error)}</p>;
  const s = q.data;
  const pages = s.assets.filter((a) => a.kind === 'page');
  const orphans = s.assets.filter((a) => a.kind === 'instagram' && !pages.some((p) => p.metaId === a.parentMetaId));
  const conn = s.connection;
  const expiryDays = conn?.tokenExpiresAt ? daysUntil(conn.tokenExpiresAt.slice(0, 10)) : null;

  const assetRow = (a: MetaAsset, nested = false) => (
    <div className={`flex flex-wrap items-center gap-3 ${nested ? 'ml-6 border-l border-slate-100 pl-4' : ''}`}>
      <Avatar url={a.pictureUrl} kind={a.kind} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{a.name}{a.username && <span className="ml-1.5 font-normal text-brand-muted">@{a.username}</span>}</p>
        <p className="text-xs text-brand-muted">
          {t(a.kind === 'page' ? 'meta.pageKind' : 'meta.igKind')}{a.category && ` · ${a.category}`} · {t('meta.lastChecked')}: {f.dateTime(a.lastCheckedAt)}
        </p>
        {a.status === 'needs_reauth' && <p className="mt-0.5 text-xs font-medium text-red-700">{t('meta.needsReauthHint')}</p>}
        {a.lastError && a.status === 'active' && <p className="mt-0.5 text-xs text-amber-700">{a.lastError}</p>}
      </div>
      <Badge tone={a.status === 'active' ? 'good' : 'bad'}>{t(`meta.status.${a.status}`)}</Badge>
      <div className="flex gap-1">
        <button type="button" className="btn-ghost !p-2" disabled={checking === a.id} aria-label={`${t('meta.check')}: ${a.name}`}
          onClick={() => { setChecking(a.id); void run(() => check.mutateAsync(a.id), t('meta.checkOk')).finally(() => setChecking(null)); }}>
          {checking === a.id ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
        </button>
        <button type="button" className="btn-ghost !p-2 hover:!text-red-700" aria-label={`${t('meta.disconnect')}: ${a.name}`} onClick={() => setRemoving(a)}><Unplug className="size-4" aria-hidden /></button>
      </div>
    </div>
  );

  return (
    <div className="max-w-4xl space-y-5">
      <section className="card space-y-4 p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold">{t('meta.title')}</h2>
          <p className="mt-1 text-sm text-brand-muted">{t('meta.intro')}</p>
        </div>

        {!s.configured ? (
          <div className="space-y-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900" role="status">
            <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" aria-hidden />{t('meta.notConfigured')}</p>
            <p>{t('meta.missingEnv')}</p>
            <ul className="list-disc pl-5 font-mono text-xs">{s.missingEnv.map((m) => <li key={m}>{m}</li>)}</ul>
            <p className="text-xs">{t('meta.envHelp')}</p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={connect.isPending} onClick={() => void startConnect()}>
              {connect.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
              {t(conn ? 'meta.reconnect' : 'meta.connect')}
            </button>
            {conn && (
              <>
                <button type="button" className="btn-ghost border border-slate-200" disabled={sync.isPending} onClick={() => void run(() => sync.mutateAsync(), t('meta.synced'))}>
                  {sync.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
                  {t('meta.sync')}
                </button>
                <button type="button" className="btn-ghost border border-red-200 text-red-700 hover:!bg-red-50" onClick={() => setRemoving('all')}><Unplug className="size-4" aria-hidden />{t('meta.disconnectAll')}</button>
              </>
            )}
          </div>
        )}

        {conn && (
          <dl className="grid gap-3 rounded-2xl bg-sky-50/60 p-4 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-brand-muted">{t('meta.account')}</dt><dd className="font-medium">{conn.name}</dd></div>
            <div><dt className="text-xs text-brand-muted">{t('meta.connectedAt')}</dt><dd className="font-medium">{f.dateTime(conn.connectedAt)}</dd></div>
            <div>
              <dt className="text-xs text-brand-muted">{t('meta.tokenExpires')}</dt>
              <dd className="font-medium">
                {conn.tokenExpiresAt ? <>{f.day(conn.tokenExpiresAt.slice(0, 10))} {expiryDays !== null && <Badge tone={expiryDays <= 7 ? 'bad' : expiryDays <= 14 ? 'warn' : 'neutral'}>{t('meta.tokenDaysLeft', { days: f.num(Math.max(0, expiryDays)) })}</Badge>}</> : t('meta.tokenNoExpiry')}
              </dd>
            </div>
          </dl>
        )}
        {conn && s.loginMode === 'scope' && conn.missingScopes.length > 0 && (
          <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900" role="status">
            <p className="font-semibold">{t('meta.missingScopes')}</p>
            <p className="mt-1 text-xs">{t('meta.missingScopesHint')}</p>
            <p className="mt-2 font-mono text-xs">{conn.missingScopes.join(', ')}</p>
          </div>
        )}
      </section>

      {s.configured && (
        <section className="card space-y-4 p-5 sm:p-6" aria-labelledby="meta-assets">
          <h2 id="meta-assets" className="text-lg font-semibold">{t('meta.assets')}</h2>
          {pages.length === 0 && orphans.length === 0 ? <EmptyState text={t('meta.noAssets')} /> : (
            <ul className="space-y-4">
              {pages.map((p) => {
                const igs = s.assets.filter((a) => a.kind === 'instagram' && a.parentMetaId === p.metaId);
                return (
                  <li key={p.id} className="space-y-3 rounded-2xl border border-slate-100 p-4">
                    {assetRow(p)}
                    {igs.length === 0 ? <p className="ml-6 border-l border-slate-100 pl-4 text-xs text-brand-muted">{t('meta.noInstagram')}</p> : igs.map((ig) => <div key={ig.id}>{assetRow(ig, true)}</div>)}
                  </li>
                );
              })}
              {orphans.map((a) => <li key={a.id} className="rounded-2xl border border-slate-100 p-4">{assetRow(a)}</li>)}
            </ul>
          )}
        </section>
      )}

      <section className="card space-y-4 p-5 sm:p-6" aria-labelledby="meta-setup">
        <div>
          <h2 id="meta-setup" className="text-lg font-semibold">{t('meta.setup')}</h2>
          <p className="mt-1 text-sm text-brand-muted">{t('meta.setupHint', { version: s.graphVersion, mode: t(`meta.loginMode.${s.loginMode}`) })}</p>
        </div>
        <CopyField label={t('meta.redirectUri')} value={s.redirectUri} hint={t('meta.redirectUriHint')} />
        <CopyField label={t('meta.webhookUrl')} value={s.webhook.url} hint={t('meta.webhookHint')} />
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div><p className="text-xs text-brand-muted">{t('meta.verifyToken')}</p><Badge tone={s.webhook.verifyTokenSet ? 'good' : 'warn'}>{t(s.webhook.verifyTokenSet ? 'meta.verifyTokenSet' : 'meta.verifyTokenMissing')}</Badge></div>
          <div><p className="text-xs text-brand-muted">{t('meta.events')}</p><p className="font-semibold">{f.num(s.webhook.events)}</p></div>
          <div><p className="text-xs text-brand-muted">{t('meta.lastEvent')}</p><p className="font-semibold">{s.webhook.lastEventAt ? f.dateTime(s.webhook.lastEventAt) : t('meta.noEvents')}</p></div>
        </div>
        <details className="text-xs text-brand-muted">
          <summary className="cursor-pointer font-medium text-brand-ink">{t('meta.permissions')}</summary>
          <p className="mt-2 font-mono leading-relaxed">{s.requiredScopes.join(', ')}</p>
        </details>
      </section>

      {removing && (
        <Modal title={t('meta.disconnect')} onClose={() => setRemoving(null)}>
          <p className="text-sm">{removing === 'all' ? t('meta.disconnectAllConfirm') : t(removing.kind === 'page' ? 'meta.disconnectPageConfirm' : 'meta.disconnectIgConfirm', { name: removing.name })}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setRemoving(null)}>{t('common.cancel')}</button>
            <button type="button" className="btn-primary !bg-red-600 !text-white hover:!bg-red-700" disabled={disconnect.isPending || disconnectAll.isPending}
              onClick={async () => {
                const target = removing;
                await run(() => (target === 'all' ? disconnectAll.mutateAsync() : disconnect.mutateAsync(target.id)), t('meta.disconnected'));
                setRemoving(null);
              }}>
              {t('meta.disconnect')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
