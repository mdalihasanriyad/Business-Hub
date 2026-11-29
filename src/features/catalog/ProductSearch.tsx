import { useState } from 'react';
import { Search } from 'lucide-react';
import { ProductThumb } from '../../components/ui';
import { useDebounced } from '../../hooks/useDebounced';
import { useI18n } from '../../i18n/I18nProvider';
import { useFormat } from '../../lib/format';
import { useProducts } from '../../services/catalog';
import type { Product } from '../../types/catalog';

/** Search-as-you-type picker of ACTIVE products; shows price and current stock. */
export function ProductSearch({ onPick }: { onPick: (p: Product) => void }) {
  const { t } = useI18n();
  const f = useFormat();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 250);
  const res = useProducts({ q: dq, status: 'active', sort: 'name', dir: 'asc', page: 1, pageSize: 6 }, dq.length > 0);
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input className="input pl-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('orders.searchProduct')} aria-label={t('orders.f.addProduct')} />
      </div>
      {dq && res.data && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-white">
          {res.data.items.length === 0 && <li className="px-3 py-3 text-sm text-brand-muted">{t('common.noResults')}</li>}
          {res.data.items.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { onPick(p); setQ(''); }} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-sky-50">
                <ProductThumb imageId={p.imageId} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="block text-xs text-brand-muted">{p.sku} · {f.money(p.sellingPrice)}</span>
                </span>
                <span className={`text-xs ${p.stockQuantity <= 0 ? 'font-semibold text-red-700' : 'text-brand-muted'}`}>{t('orders.stockCount', { n: f.num(p.stockQuantity) })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
