import { Package } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { translations, type TKey } from '../i18n/translations';
import { daysUntil, useFormat } from '../lib/format';
import type { Product } from '../types/catalog';

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';
const TONES: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  good: 'bg-emerald-50 text-emerald-800',
  warn: 'bg-amber-50 text-amber-800',
  bad: 'bg-red-50 text-red-700',
  info: 'bg-sky-100 text-sky-900',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}

export function StockBadge({ p }: { p: Pick<Product, 'stockQuantity' | 'minStockLevel'> }) {
  const { t } = useI18n();
  if (p.stockQuantity <= 0) return <Badge tone="bad">{t('stock.out')}</Badge>;
  if (p.stockQuantity <= p.minStockLevel) return <Badge tone="warn">{t('stock.low')}</Badge>;
  return <Badge tone="good">{t('stock.ok')}</Badge>;
}

export function ExpiryBadge({ days }: { days: number | null }) {
  const { t } = useI18n();
  const f = useFormat();
  if (days === null) return null;
  if (days < 0) return <Badge tone="bad">{t('expiry.expired')}</Badge>;
  if (days === 0) return <Badge tone="bad">{t('expiry.today')}</Badge>;
  return <Badge tone={days <= 30 ? 'warn' : 'neutral'}>{t('expiry.daysLeft', { days: f.num(days) })}</Badge>;
}

export function ExpiryCell({ iso }: { iso: string | null }) {
  const f = useFormat();
  if (!iso) return <span className="text-brand-muted">—</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span>{f.day(iso)}</span>
      <ExpiryBadge days={daysUntil(iso)} />
    </span>
  );
}

export function ProductThumb({ imageId, className = 'size-12' }: { imageId: string | null; className?: string }) {
  return imageId ? (
    <img src={`/api/files/${imageId}`} alt="" loading="lazy" className={`${className} shrink-0 rounded-xl border border-slate-100 bg-white object-cover`} />
  ) : (
    <span className={`${className} grid shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-500`}>
      <Package className="size-1/2" aria-hidden />
    </span>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dashed border-slate-200 bg-white/60 px-4 py-10 text-center text-sm text-brand-muted">{text}</p>;
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div className="space-y-2" role="status" aria-label={t('common.loading')}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-14 animate-pulse rounded-xl bg-sky-50" />
      ))}
    </div>
  );
}

/** Reasons are stored as codes; show a translation when we have one, otherwise the raw text. */
export function useReasonLabel() {
  const { t } = useI18n();
  return (reason: string | null) => {
    if (!reason) return '';
    const key = `reason.${reason}` as TKey;
    return key in translations.bn ? t(key) : reason;
  };
}

const ORDER_TONE = {
  pending: 'warn',
  confirmed: 'info',
  processing: 'info',
  ready_to_ship: 'info',
  shipped: 'info',
  delivered: 'good',
  cancelled: 'bad',
  returned: 'bad',
} as const;
const PAY_TONE = { unpaid: 'bad', partial: 'warn', paid: 'good' } as const;

export function OrderStatusBadge({ status }: { status: keyof typeof ORDER_TONE }) {
  const { t } = useI18n();
  return <Badge tone={ORDER_TONE[status]}>{t(`ostatus.${status}`)}</Badge>;
}
export function PayStatusBadge({ status }: { status: keyof typeof PAY_TONE }) {
  const { t } = useI18n();
  return <Badge tone={PAY_TONE[status]}>{t(`pstatus.${status}`)}</Badge>;
}

/** Customer balance: positive = owes us, negative = credit in the customer's favour. */
export function DueAmount({ poisha }: { poisha: number }) {
  const { t } = useI18n();
  const f = useFormat();
  if (poisha > 0) return <span className="font-semibold text-red-700">{f.money(poisha)}</span>;
  if (poisha < 0) return <span className="font-semibold text-emerald-700">{f.money(-poisha)} <span className="text-xs font-medium">({t('customers.credit')})</span></span>;
  return <span className="text-brand-muted">—</span>;
}

const PUR_TONE = { draft: 'warn', received: 'good', cancelled: 'bad' } as const;
export function PurchaseStatusBadge({ status }: { status: keyof typeof PUR_TONE }) {
  const { t } = useI18n();
  return <Badge tone={PUR_TONE[status]}>{t(`purstatus.${status}`)}</Badge>;
}

/** What WE owe a supplier: positive = we owe them, negative = we prepaid (credit with them). */
export function PayableAmount({ poisha }: { poisha: number }) {
  const { t } = useI18n();
  const f = useFormat();
  if (poisha > 0) return <span className="font-semibold text-red-700">{f.money(poisha)}</span>;
  if (poisha < 0) return <span className="font-semibold text-emerald-700">{f.money(-poisha)} <span className="text-xs font-medium">({t('suppliers.prepaid')})</span></span>;
  return <span className="text-brand-muted">—</span>;
}

const SOCIAL_TONE = { draft: 'neutral', scheduled: 'info', publishing: 'warn', published: 'good', partial: 'warn', failed: 'bad' } as const;
const TARGET_TONE = { pending: 'neutral', publishing: 'warn', published: 'good', failed: 'bad' } as const;
export function SocialStatusBadge({ status }: { status: keyof typeof SOCIAL_TONE }) {
  const { t } = useI18n();
  return <Badge tone={SOCIAL_TONE[status]}>{t(`social.status.${status}`)}</Badge>;
}
export function TargetStatusBadge({ status }: { status: keyof typeof TARGET_TONE }) {
  const { t } = useI18n();
  return <Badge tone={TARGET_TONE[status]}>{t(`social.tstatus.${status}`)}</Badge>;
}
