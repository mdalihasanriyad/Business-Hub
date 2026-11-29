import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Facebook, Instagram, Loader2, Pencil, Send, Trash2, Undo2 } from 'lucide-react';
import { Modal } from '../components/Modal';
import { PostPreview } from '../components/PostPreview';
import { useToast } from '../components/Toast';
import { ListSkeleton, SocialStatusBadge, TargetStatusBadge } from '../components/ui';
import { useI18n } from '../i18n/I18nProvider';
import { ApiError } from '../lib/errors';
import { useFormat } from '../lib/format';
import { useDeletePost, usePublishPost, useSocialPost, useSocialTargets, useUnschedulePost } from '../services/social';
import { NotFoundPage } from './StatusPages';

export default function SocialPostPage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const q = useSocialPost(id);
  const targets = useSocialTargets();
  const publish = usePublishPost();
  const unschedule = useUnschedulePost();
  const del = useDeletePost();
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) return q.error instanceof ApiError && q.error.status === 404 ? <NotFoundPage /> : <p role="alert" className="text-sm text-red-700">{te(q.error)}</p>;
  const p = q.data.post;
  const editable = ['draft', 'scheduled', 'failed'].includes(p.status) && !p.targets.some((x) => x.status === 'published');
  const publishable = ['draft', 'scheduled', 'failed', 'partial'].includes(p.status);
  const retrying = p.status === 'failed' || p.status === 'partial';
  const assetFor = (assetId: string) => targets.data?.items.find((a) => a.id === assetId);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error(te(e));
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/social" className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{t('social.title')}</Link>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2"><SocialStatusBadge status={p.status} />{p.status === 'publishing' && <Loader2 className="size-4 animate-spin text-brand" aria-label={t('social.publishing')} />}</div>
            <p className="mt-2 text-sm text-brand-muted">
              {p.status === 'scheduled' && p.scheduledAt && <>{t('social.scheduledFor')} <strong className="text-brand-ink">{f.dateTime(p.scheduledAt)}</strong> · </>}
              {t('social.createdBy', { name: p.createdByName })} · {f.dateTime(p.createdAt)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {publishable && (
              <button type="button" className="btn-primary" disabled={publish.isPending} onClick={() => void run(() => publish.mutateAsync(p.id), t('social.publishedMsg'))}>
                {publish.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
                {t(retrying ? 'social.retry' : 'social.publishNow')}
              </button>
            )}
            {p.status === 'scheduled' && <button type="button" className="btn-ghost border border-slate-200" onClick={() => void run(() => unschedule.mutateAsync(p.id), t('social.unscheduled'))}><Undo2 className="size-4" aria-hidden />{t('social.unschedule')}</button>}
            {editable && <Link to={`/social/${p.id}/edit`} className="btn-ghost border border-slate-200"><Pencil className="size-4" aria-hidden />{t('common.edit')}</Link>}
            {editable && <button type="button" className="btn-ghost border border-red-200 text-red-700 hover:!bg-red-50" onClick={() => setConfirmDelete(true)}><Trash2 className="size-4" aria-hidden />{t('social.delete')}</button>}
          </div>
        </div>
        {publish.isPending && <p className="mt-3 text-xs text-brand-muted" role="status">{t('social.publishingHint')}</p>}
        {(p.status === 'partial' || p.status === 'failed') && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{t('social.retryHint')}</p>}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <section className="space-y-4">
          <div className="card space-y-3 p-5">
            <h2 className="text-sm font-semibold">{t('social.f.text')}</h2>
            <p className="whitespace-pre-line text-sm">{p.text || <span className="text-brand-muted">{t('social.noText')}</span>}</p>
            {p.instagramText && <><h3 className="pt-2 text-xs font-semibold text-brand-muted">{t('social.f.instagramCaption')}</h3><p className="whitespace-pre-line text-sm">{p.instagramText}</p></>}
            {p.link && <p className="truncate text-xs text-brand-muted">{p.link}</p>}
          </div>
          <div className="card p-5">
            <h2 className="mb-3 text-sm font-semibold">{t('social.targetsResult')}</h2>
            <ul className="divide-y divide-slate-100">
              {p.targets.map((tg) => (
                <li key={tg.assetId} className="space-y-1 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    {tg.kind === 'page' ? <Facebook className="size-4 text-sky-700" aria-hidden /> : <Instagram className="size-4 text-pink-600" aria-hidden />}
                    <span className="font-medium">{tg.name}{tg.username && <span className="ml-1 font-normal text-brand-muted">@{tg.username}</span>}</span>
                    <TargetStatusBadge status={tg.status} />
                    {tg.permalink && <a href={tg.permalink} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-xs font-medium text-sky-800 hover:underline">{t('social.viewPost')}<ExternalLink className="size-3" aria-hidden /></a>}
                  </div>
                  {tg.error && <p className="text-xs font-medium text-red-700">{tg.error}</p>}
                  {tg.publishedAt && <p className="text-xs text-brand-muted">{f.dateTime(tg.publishedAt)}</p>}
                </li>
              ))}
            </ul>
          </div>
        </section>
        <aside className="space-y-3">
          <h2 className="text-sm font-semibold">{t('social.preview')}</h2>
          {p.targets.slice(0, 2).map((tg) => {
            const a = assetFor(tg.assetId);
            return <PostPreview key={tg.assetId} kind={tg.kind} name={tg.name} pictureUrl={a?.pictureUrl ?? null} text={tg.kind === 'instagram' ? p.instagramText ?? p.text : p.text} mediaIds={p.mediaIds} link={p.link ?? undefined} />;
          })}
        </aside>
      </div>

      {confirmDelete && (
        <Modal title={t('social.delete')} onClose={() => setConfirmDelete(false)}>
          <p className="text-sm">{t('social.deleteConfirm')}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setConfirmDelete(false)}>{t('common.cancel')}</button>
            <button type="button" className="btn-primary !bg-red-600 !text-white hover:!bg-red-700" disabled={del.isPending}
              onClick={async () => { try { await del.mutateAsync(p.id); toast.success(t('social.deleted')); navigate('/social', { replace: true }); } catch (e) { toast.error(te(e)); setConfirmDelete(false); } }}>
              {t('social.delete')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
