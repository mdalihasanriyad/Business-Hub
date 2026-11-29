import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowLeftRight, Facebook, ImagePlus, Instagram, Loader2, Send, Trash2 } from 'lucide-react';
import { Field } from '../components/Field';
import { PostPreview } from '../components/PostPreview';
import { useToast } from '../components/Toast';
import { Badge, ListSkeleton } from '../components/ui';
import { ProductSearch } from '../features/catalog/ProductSearch';
import { useI18n } from '../i18n/I18nProvider';
import { fromDhakaLocalInput, toDhakaLocalInput, useFormat } from '../lib/format';
import { prepareJpeg } from '../lib/image';
import { useProduct } from '../services/catalog';
import { uploadPostImage, usePublishPost, useSavePost, useSocialPost, useSocialTargets } from '../services/social';
import type { Product } from '../types/catalog';
import { IG_CAPTION_MAX, IG_HASHTAGS_MAX, IG_MAX_IMAGES, type SocialPost } from '../types/social';
import { NotFoundPage } from './StatusPages';

interface Img {
  id: string;
  ratio: number;
}

export default function SocialComposePage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const post = useSocialPost(id);
  const productId = id ? undefined : sp.get('productId') ?? undefined;
  const product = useProduct(productId);

  if (id) {
    if (post.isPending) return <ListSkeleton rows={4} />;
    if (post.isError) return <NotFoundPage />;
    const p = post.data.post;
    if (!['draft', 'scheduled', 'failed'].includes(p.status) || p.targets.some((x) => x.status === 'published')) return <NotFoundPage />;
    return <Composer key={p.id} initial={p} />;
  }
  if (productId && product.isPending) return <ListSkeleton rows={4} />;
  return <Composer product={product.data?.product} />;
}

function Composer({ initial, product }: { initial?: SocialPost; product?: Product }) {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const targetsQ = useSocialTargets();
  const save = useSavePost();
  const publish = usePublishPost();

  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial?.targets.map((x) => x.assetId) ?? []));
  const [text, setText] = useState(() => initial?.text ?? (product ? `${product.name}\n${f.money(product.sellingPrice - product.discount)}${product.description ? `\n\n${product.description.slice(0, 400)}` : ''}` : ''));
  const [igOverride, setIgOverride] = useState(Boolean(initial?.instagramText));
  const [igText, setIgText] = useState(initial?.instagramText ?? '');
  const [link, setLink] = useState(initial?.link ?? '');
  const [images, setImages] = useState<Img[]>(() => initial?.mediaIds.map((id) => ({ id, ratio: 1 })) ?? []);
  const [fit, setFit] = useState(true);
  const [busy, setBusy] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [mode, setMode] = useState<'now' | 'schedule'>(initial?.scheduledAt ? 'schedule' : 'now');
  const [when, setWhen] = useState(initial?.scheduledAt ? toDhakaLocalInput(initial.scheduledAt) : '');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<null | 'draft' | 'go'>(null);
  const imagesRef = useRef(images);
  const autoPhoto = useRef(false);
  useEffect(() => {
    imagesRef.current = images;
  });

  const items = targetsQ.data?.items ?? [];
  const pages = items.filter((a) => a.kind === 'page');
  const orphans = items.filter((a) => a.kind === 'instagram' && !pages.some((p) => p.metaId === a.parentMetaId));
  const chosen = items.filter((a) => selected.has(a.id));
  const hasIg = chosen.some((a) => a.kind === 'instagram');
  const hasFb = chosen.some((a) => a.kind === 'page');
  const igCaption = igOverride ? igText : text;
  const hashtags = (igCaption.match(/(^|\s)#\w/g) ?? []).length;

  const addBlobs = async (files: Blob[]) => {
    setBusy(true);
    setImgError(null);
    const base = imagesRef.current;
    const added: Img[] = [];
    try {
      for (const file of files) {
        const current = [...base, ...added];
        if (current.length >= IG_MAX_IMAGES) {
          setImgError(t('social.maxImages'));
          break;
        }
        // carousel items must share one shape, so later images follow the first one
        const prepared = await prepareJpeg(file, { fitInstagram: fit, ratio: fit && current.length > 0 ? current[0]!.ratio : undefined });
        const { imageId } = await uploadPostImage(prepared.data);
        added.push({ id: imageId, ratio: prepared.width / prepared.height });
        setImages([...base, ...added]);
      }
    } catch (e) {
      setImgError(te(e));
    } finally {
      setBusy(false);
    }
  };
  const addProductPhoto = async (p: Product) => {
    if (!p.imageId) return setImgError(t('social.noProductPhoto'));
    try {
      const res = await fetch(`/api/files/${p.imageId}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('fetch');
      await addBlobs([await res.blob()]);
    } catch {
      setImgError(t('social.noProductPhoto'));
    }
  };
  useEffect(() => {
    if (product?.imageId && !autoPhoto.current) {
      autoPhoto.current = true;
      void addProductPhoto(product);
    }
    // run once: pull the product's photo into a new post
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const move = (i: number, d: -1 | 1) =>
    setImages((cur) => {
      const n = [...cur];
      const j = i + d;
      if (j < 0 || j >= n.length) return cur;
      [n[i], n[j]] = [n[j]!, n[i]!];
      return n;
    });

  const validate = (action: 'draft' | 'go'): string | null => {
    if (chosen.length === 0) return t('social.err.noTarget');
    if (!text.trim() && images.length === 0) return t('social.err.empty');
    if (hasIg && images.length === 0) return t('errors.social_instagram_needs_image');
    if (hasIg && igCaption.length > IG_CAPTION_MAX) return t('errors.social_caption_too_long');
    if (hasIg && hashtags > IG_HASHTAGS_MAX) return t('errors.social_too_many_hashtags');
    if (hasFb && link.trim() && images.length > 0) return t('errors.social_link_with_media');
    if (action === 'go' && mode === 'schedule') {
      if (!when) return t('social.err.noTime');
      if (new Date(fromDhakaLocalInput(when)).getTime() < Date.now() + 120_000) return t('errors.social_schedule_past');
    }
    return null;
  };

  const submit = async (action: 'draft' | 'go') => {
    setError(null);
    const problem = validate(action);
    if (problem) return setError(problem);
    setWorking(action);
    const scheduleAt = action === 'go' && mode === 'schedule' ? fromDhakaLocalInput(when) : undefined;
    const body = { text, instagramText: igOverride && igText.trim() ? igText : undefined, link: link.trim() || undefined, mediaIds: images.map((i) => i.id), targetIds: [...selected], scheduleAt };
    let savedId: string | null = null;
    try {
      savedId = (await save.mutateAsync({ id: initial?.id, body })).post.id;
      if (action === 'go' && mode === 'now') {
        await publish.mutateAsync(savedId); // can take up to a minute while Meta processes images
        toast.success(t('social.publishedMsg'));
      } else {
        toast.success(t(scheduleAt ? 'social.scheduledMsg' : 'social.draftSaved'));
      }
      navigate(`/social/${savedId}`, { replace: true });
    } catch (e) {
      if (savedId) {
        // saved, but publishing failed: the post page shows what went wrong per account
        toast.error(te(e));
        navigate(`/social/${savedId}`, { replace: true });
      } else {
        setError(te(e));
        setWorking(null);
      }
    }
  };

  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) void addBlobs(files);
  };
  const first = (kind: 'page' | 'instagram') => chosen.find((a) => a.kind === kind);
  const minWhen = toDhakaLocalInput(new Date(Date.now() + 120_000).toISOString());

  const targetRow = (a: (typeof items)[number], nested = false) => (
    <label key={a.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 transition ${selected.has(a.id) ? 'border-brand bg-sky-50' : 'border-slate-100 hover:bg-slate-50'} ${a.status !== 'active' ? 'cursor-not-allowed opacity-60' : ''} ${nested ? 'ml-6' : ''}`}>
      <input type="checkbox" className="size-4 accent-sky-600" checked={selected.has(a.id)} disabled={a.status !== 'active'} onChange={() => toggle(a.id)} />
      {a.pictureUrl ? <img src={a.pictureUrl} alt="" referrerPolicy="no-referrer" className="size-9 rounded-full object-cover" /> : <span className="grid size-9 place-items-center rounded-full bg-sky-50 text-sky-600">{a.kind === 'page' ? <Facebook className="size-4" aria-hidden /> : <Instagram className="size-4" aria-hidden />}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{a.name}{a.username && <span className="ml-1 font-normal text-brand-muted">@{a.username}</span>}</span>
        <span className="text-xs text-brand-muted">{t(a.kind === 'page' ? 'meta.pageKind' : 'meta.igKind')}</span>
      </span>
      {a.status !== 'active' && <Badge tone="bad">{t('meta.status.needs_reauth')}</Badge>}
    </label>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link to={initial ? `/social/${initial.id}` : '/social'} className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{t('social.title')}</Link>
      <h1 className="text-2xl font-bold">{t(initial ? 'social.edit' : 'social.new')}</h1>

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <section className="card space-y-3 p-5" aria-labelledby="sc-targets">
            <h2 id="sc-targets" className="text-sm font-semibold">{t('social.f.targets')}</h2>
            {targetsQ.isPending ? <ListSkeleton rows={2} /> : items.length === 0 ? (
              <p className="rounded-xl bg-amber-50 px-3 py-3 text-sm text-amber-900">{t('social.noTargets')} <Link to="/settings?tab=integrations" className="font-semibold underline">{t('social.goIntegrations')}</Link></p>
            ) : (
              <div className="space-y-2">
                {pages.map((p) => (
                  <div key={p.id} className="space-y-2">
                    {targetRow(p)}
                    {items.filter((a) => a.kind === 'instagram' && a.parentMetaId === p.metaId).map((ig) => targetRow(ig, true))}
                  </div>
                ))}
                {orphans.map((a) => targetRow(a))}
              </div>
            )}
          </section>

          <section className="card space-y-4 p-5">
            <Field id="sc-text" label={t('social.f.text')} hint={t('social.f.textHint')}>
              <textarea id="sc-text" rows={6} className="input" value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
            {hasIg && (
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-sky-600" checked={igOverride} onChange={(e) => setIgOverride(e.target.checked)} />
                  {t('social.f.differentCaption')}
                </label>
                {igOverride && <textarea aria-label={t('social.f.instagramCaption')} rows={4} className="input" value={igText} onChange={(e) => setIgText(e.target.value)} />}
                <p className={`text-xs ${igCaption.length > IG_CAPTION_MAX || hashtags > IG_HASHTAGS_MAX ? 'font-medium text-red-700' : 'text-brand-muted'}`}>
                  {t('social.igCounter', { chars: f.num(igCaption.length), max: f.num(IG_CAPTION_MAX), tags: f.num(hashtags), maxTags: f.num(IG_HASHTAGS_MAX) })}
                </p>
              </div>
            )}
            {hasFb && (
              <Field id="sc-link" label={t('social.f.link')} hint={t('social.f.linkHint')}>
                <input id="sc-link" type="url" inputMode="url" className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
              </Field>
            )}
          </section>

          <section className="card space-y-4 p-5" aria-labelledby="sc-images">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="sc-images" className="text-sm font-semibold">{t('social.f.images')} <span className="font-normal text-brand-muted">({f.num(images.length)}/{f.num(IG_MAX_IMAGES)})</span></h2>
              <label className="btn-ghost cursor-pointer border border-slate-200">
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
                {t('social.addImages')}
                <input type="file" accept="image/*" multiple className="sr-only" disabled={busy || images.length >= IG_MAX_IMAGES} onChange={onFiles} />
              </label>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 size-4 accent-sky-600" checked={fit} onChange={(e) => setFit(e.target.checked)} />
              <span>{t('social.f.fit')}<span className="block text-xs text-brand-muted">{t('social.f.fitHint')}</span></span>
            </label>
            <div>
              <p className="mb-2 text-xs font-medium text-brand-muted">{t('social.f.fromProduct')}</p>
              <ProductSearch onPick={(p) => void addProductPhoto(p)} />
            </div>
            {imgError && <p role="alert" className="text-xs font-medium text-red-600">{imgError}</p>}
            {images.length > 0 && (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {images.map((im, i) => (
                  <li key={im.id} className="relative overflow-hidden rounded-xl border border-slate-100">
                    <img src={`/api/files/${im.id}`} alt={t('social.imageN', { n: f.num(i + 1) })} className="aspect-square w-full object-cover" />
                    <div className="absolute inset-x-0 bottom-0 flex justify-between bg-slate-900/60 p-1">
                      <button type="button" className="rounded p-1 text-white hover:bg-white/20 disabled:opacity-40" disabled={i === 0} aria-label={t('social.moveLeft')} onClick={() => move(i, -1)}><ArrowLeftRight className="size-3.5 rotate-180" aria-hidden /></button>
                      <button type="button" className="rounded p-1 text-white hover:bg-white/20" aria-label={t('social.removeImage')} onClick={() => setImages((c) => c.filter((x) => x.id !== im.id))}><Trash2 className="size-3.5" aria-hidden /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {hasIg && images.length > 1 && <p className="text-xs text-brand-muted">{t('social.carouselNote')}</p>}
            <p className="text-xs text-brand-muted">{t('social.publicUrlNote')}</p>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <section className="card space-y-3 p-5">
            <h2 className="text-sm font-semibold">{t('social.when')}</h2>
            <div role="radiogroup" aria-label={t('social.when')} className="space-y-2 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="mode" className="accent-sky-600" checked={mode === 'now'} onChange={() => setMode('now')} />{t('social.publishNow')}</label>
              <label className="flex items-center gap-2"><input type="radio" name="mode" className="accent-sky-600" checked={mode === 'schedule'} onChange={() => setMode('schedule')} />{t('social.schedule')}</label>
            </div>
            {mode === 'schedule' && (
              <Field id="sc-when" label={t('social.scheduleAt')} hint={t('social.scheduleHint')}>
                <input id="sc-when" type="datetime-local" className="input" min={minWhen} value={when} onChange={(e) => setWhen(e.target.value)} />
              </Field>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold">{t('social.preview')}</h2>
            {chosen.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-brand-muted">{t('social.previewEmpty')}</p> : (
              (['page', 'instagram'] as const).map((k) => {
                const a = first(k);
                return a ? <PostPreview key={k} kind={k} name={a.name} pictureUrl={a.pictureUrl} text={k === 'instagram' ? igCaption : text} mediaIds={images.map((i) => i.id)} link={link} /> : null;
              })
            )}
          </section>

          {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
          {working === 'go' && mode === 'now' && <p role="status" className="text-xs text-brand-muted">{t('social.publishingHint')}</p>}
          <div className="flex flex-col gap-2">
            <button type="button" className="btn-primary w-full" disabled={working !== null || busy} onClick={() => void submit('go')}>
              {working === 'go' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
              {t(mode === 'schedule' ? 'social.schedule' : 'social.publishNow')}
            </button>
            <button type="button" className="btn-ghost w-full border border-slate-200" disabled={working !== null || busy} onClick={() => void submit('draft')}>
              {working === 'draft' && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {t('social.saveDraft')}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
