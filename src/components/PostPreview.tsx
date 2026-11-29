import { Facebook, Instagram } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';

/** Rough preview of how a post will look; the networks render the final result themselves. */
export function PostPreview({ kind, name, pictureUrl, text, mediaIds, link }: { kind: 'page' | 'instagram'; name: string; pictureUrl: string | null; text: string; mediaIds: string[]; link?: string }) {
  const { t } = useI18n();
  const Icon = kind === 'page' ? Facebook : Instagram;
  const shown = mediaIds.slice(0, 4);
  return (
    <figure className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-sm shadow-sm" aria-label={t(kind === 'page' ? 'social.previewFacebook' : 'social.previewInstagram')}>
      <figcaption className="flex items-center gap-2 px-3 py-2.5">
        {pictureUrl ? <img src={pictureUrl} alt="" referrerPolicy="no-referrer" className="size-8 rounded-full object-cover" /> : <span className="grid size-8 place-items-center rounded-full bg-sky-50 text-sky-600"><Icon className="size-4" aria-hidden /></span>}
        <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
        <Icon className="size-4 text-slate-400" aria-hidden />
      </figcaption>
      {kind === 'page' && text && <p className="whitespace-pre-line break-words px-3 pb-2 text-[13px]">{text.length > 400 ? `${text.slice(0, 400)}…` : text}</p>}
      {shown.length > 0 && (
        <div className={`grid gap-0.5 bg-slate-100 ${shown.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {shown.map((id, i) => (
            <div key={id} className="relative">
              <img src={`/api/files/${id}`} alt="" className={`w-full object-cover ${shown.length === 1 ? 'max-h-80' : 'aspect-square'}`} />
              {i === 3 && mediaIds.length > 4 && <span className="absolute inset-0 grid place-items-center bg-slate-900/50 text-lg font-bold text-white">+{mediaIds.length - 4}</span>}
            </div>
          ))}
        </div>
      )}
      {kind === 'instagram' && text && <p className="whitespace-pre-line break-words px-3 py-2 text-[13px]"><span className="font-semibold">{name} </span>{text.length > 220 ? `${text.slice(0, 220)}…` : text}</p>}
      {link && kind === 'page' && shown.length === 0 && <p className="mx-3 mb-3 truncate rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">{link}</p>}
    </figure>
  );
}
