import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Facebook, Instagram, Pencil, Plus, Search, Send, Trash2 } from 'lucide-react';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { useToast } from '../components/Toast';
import { EmptyState, ListSkeleton, SocialStatusBadge, TargetStatusBadge } from '../components/ui';
import { useDebounced } from '../hooks/useDebounced';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import { useDeletePost, usePublishPost, useSocialPosts } from '../services/social';
import { SOCIAL_STATUSES, type SocialPost, type SocialStatus } from '../types/social';

const EDITABLE: SocialStatus[] = ['draft', 'scheduled', 'failed'];
const PUBLISHABLE: SocialStatus[] = ['draft', 'scheduled', 'failed', 'partial'];

export function PostThumb({ id }: { id: string | undefined }) {
  return id ? <img src={`/api/files/${id}`} alt="" loading="lazy" className="size-14 shrink-0 rounded-xl border border-slate-100 object-cover" /> : <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-500"><Send className="size-5" aria-hidden /></span>;
}

export default function SocialPage() {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const [status, setStatus] = useState<SocialStatus | ''>('');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<SocialPost | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const list = useSocialPosts({ status, q, page, pageSize: 15 });
  const publish = usePublishPost();
  const del = useDeletePost();

  const publishNow = async (p: SocialPost) => {
    setBusyId(p.id);
    try {
      await publish.mutateAsync(p.id);
      toast.success(t('social.publishedMsg'));
    } catch (e) {
      toast.error(te(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('social.title')}</h1>
        <Link to="/social/new" className="btn-primary"><Plus className="size-4" aria-hidden />{t('social.new')}</Link>
      </div>

      <section className="card space-y-3 p-4" aria-label={t('common.filters')}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-10" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('social.searchPlaceholder')} aria-label={t('common.search')} />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('common.status')}>
          {(['', ...SOCIAL_STATUSES] as const).map((s) => (
            <button key={s || 'all'} type="button" aria-pressed={status === s} onClick={() => { setStatus(s); setPage(1); }}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${status === s ? 'border-brand bg-brand text-brand-ink' : 'border-slate-200 text-slate-600 hover:bg-sky-50'}`}>
              {s ? t(`social.status.${s}`) : t('common.all')}
            </button>
          ))}
        </div>
      </section>

      {list.isPending ? <ListSkeleton /> : list.isError ? (
        <div className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-red-700">{te(list.error)}</span>
          <button type="button" className="btn-primary" onClick={() => void list.refetch()}>{t('common.retry')}</button>
        </div>
      ) : list.data.items.length === 0 ? <EmptyState text={status || q ? t('common.noResults') : t('social.empty')} /> : (
        <div className={list.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
          <ul className="space-y-3">
            {list.data.items.map((p) => (
              <li key={p.id} className="card p-4">
                <div className="flex items-start gap-3">
                  <PostThumb id={p.mediaIds[0]} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SocialStatusBadge status={p.status} />
                      <span className="text-xs text-brand-muted">
                        {p.status === 'scheduled' && p.scheduledAt ? `${t('social.scheduledFor')} ${f.dateTime(p.scheduledAt)}` : p.publishedAt ? f.dateTime(p.publishedAt) : f.dateTime(p.createdAt)} · {p.createdByName}
                      </span>
                    </div>
                    <Link to={`/social/${p.id}`} className="mt-1 line-clamp-2 block whitespace-pre-line text-sm font-medium hover:underline">{p.text || t('social.noText')}</Link>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {p.targets.map((tg) => (
                        <li key={tg.assetId} className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-2 py-0.5 text-xs">
                          {tg.kind === 'page' ? <Facebook className="size-3 text-sky-700" aria-hidden /> : <Instagram className="size-3 text-pink-600" aria-hidden />}
                          <span className="max-w-32 truncate">{tg.name}</span>
                          <TargetStatusBadge status={tg.status} />
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Link to={`/social/${p.id}`} className="btn-ghost !p-2" aria-label={`${t('common.details')}`}><Eye className="size-4" aria-hidden /></Link>
                    {EDITABLE.includes(p.status) && !p.targets.some((x) => x.status === 'published') && <Link to={`/social/${p.id}/edit`} className="btn-ghost !p-2" aria-label={t('common.edit')}><Pencil className="size-4" aria-hidden /></Link>}
                    {PUBLISHABLE.includes(p.status) && (
                      <button type="button" className="btn-ghost !p-2" disabled={busyId === p.id} aria-label={t(p.status === 'failed' || p.status === 'partial' ? 'social.retry' : 'social.publishNow')} onClick={() => void publishNow(p)}>
                        <Send className="size-4" aria-hidden />
                      </button>
                    )}
                    {EDITABLE.includes(p.status) && <button type="button" className="btn-ghost !p-2 hover:!text-red-700" aria-label={t('social.delete')} onClick={() => setDeleting(p)}><Trash2 className="size-4" aria-hidden /></button>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4"><Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /></div>
        </div>
      )}

      {deleting && (
        <Modal title={t('social.delete')} onClose={() => setDeleting(null)}>
          <p className="text-sm">{t('social.deleteConfirm')}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setDeleting(null)}>{t('common.cancel')}</button>
            <button type="button" className="btn-primary !bg-red-600 !text-white hover:!bg-red-700" disabled={del.isPending}
              onClick={async () => {
                try { await del.mutateAsync(deleting.id); toast.success(t('social.deleted')); } catch (e) { toast.error(te(e)); }
                setDeleting(null);
              }}>{t('social.delete')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
