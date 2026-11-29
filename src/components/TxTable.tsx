import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import type { InvTx } from '../types/catalog';
import { Badge, EmptyState, useReasonLabel } from './ui';

const TONE = { opening: 'info', stock_in: 'good', stock_out: 'bad', adjustment: 'warn', sale: 'bad', sale_return: 'good', purchase: 'good', purchase_return: 'bad', transfer_in: 'good', transfer_out: 'bad' } as const;

export function TxTable({ items, showProduct = true }: { items: InvTx[]; showProduct?: boolean }) {
  const { t } = useI18n();
  const f = useFormat();
  const reasonLabel = useReasonLabel();
  if (items.length === 0) return <EmptyState text={t('common.noResults')} />;
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-sky-50/60 text-xs text-brand-muted">
          <tr>
            <th className="px-4 py-3 font-medium">{t('common.date')}</th>
            <th className="px-4 py-3 font-medium">{t('common.type')}</th>
            {showProduct && <th className="px-4 py-3 font-medium">{t('inventory.f.product')}</th>}
            <th className="px-4 py-3 text-right font-medium">{t('inventory.f.quantity')}</th>
            <th className="px-4 py-3 text-right font-medium">{t('inventory.balance')}</th>
            <th className="px-4 py-3 font-medium">{t('inventory.details')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((x) => (
            <tr key={x.id} className="align-top">
              <td className="whitespace-nowrap px-4 py-3">
                {f.dateTime(x.createdAt)}
                <span className="block text-xs text-brand-muted">{x.createdByName}</span>
              </td>
              <td className="px-4 py-3">
                <Badge tone={TONE[x.type]}>{t(`tx.${x.type}`)}</Badge>
              </td>
              {showProduct && (
                <td className="px-4 py-3">
                  <Link to={`/products/${x.productId}`} className="font-medium text-sky-800 hover:underline">
                    {x.productName}
                  </Link>
                  <span className="block text-xs text-brand-muted">{x.sku}</span>
                </td>
              )}
              <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${x.quantity < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                {x.quantity > 0 ? '+' : '−'}
                {f.num(Math.abs(x.quantity))}
              </td>
              <td className="px-4 py-3 text-right">{f.num(x.balanceAfter)}</td>
              <td className="px-4 py-3 text-xs text-brand-muted">
                {reasonLabel(x.reason)}
                {(x.refType === 'order' || x.refType === 'purchase') && x.refId ? (
                  <>
                    {x.reason ? ' · ' : ''}
                    <Link to={`/${x.refType === 'order' ? 'orders' : 'purchases'}/${x.refId}`} className="font-medium text-sky-800 hover:underline">{x.note}</Link>
                  </>
                ) : (
                  x.note && `${x.reason ? ' · ' : ''}${x.note}`
                )}
                {x.allocations.length > 0 && <span className="block">{x.allocations.map((a) => `${a.batchNumber} ×${f.num(Math.abs(a.quantity))}`).join(', ')}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
