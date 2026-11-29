import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDown, ArrowUp, CalendarClock, Coins, Package, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { Pagination } from '../components/Pagination';
import { Sel } from '../components/Sel';
import { TxTable } from '../components/TxTable';
import { Badge, EmptyState, ExpiryBadge, ListSkeleton, ProductThumb, StockBadge } from '../components/ui';
import { StockModal } from '../features/catalog/StockModal';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import { useBatches, useInventoryAlerts, useInventorySummary, useTransactions } from '../services/catalog';
import { useSettingsValue } from '../services/settings';
import type { BatchWithProduct, StockKind } from '../types/catalog';

type Tab = 'overview' | 'transactions' | 'batches';
const TX_TYPES = ['opening', 'stock_in', 'stock_out', 'adjustment', 'sale', 'sale_return', 'purchase', 'purchase_return'] as const;

function StatCard({ icon: Icon, label, value, tone }: { icon: LucideIcon; label: string; value: string; tone: string }) {
  return (
    <div className="card flex items-center gap-4 p-4">
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="size-5" aria-hidden /></span>
      <div className="min-w-0">
        <p className="text-xs text-brand-muted">{label}</p>
        <p className="truncate text-lg font-bold">{value}</p>
      </div>
    </div>
  );
}

function BatchRow({ b }: { b: BatchWithProduct }) {
  const f = useFormat();
  const { t } = useI18n();
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <Link to={`/products/${b.product.id}`} className="block truncate text-sm font-medium hover:underline">{b.product.name}</Link>
        <p className="text-xs text-brand-muted">{b.batchNumber === 'UNALLOCATED' ? t('inventory.unallocated') : b.batchNumber} · {f.num(b.quantityRemaining)} {t(`unit.${b.product.unit}`)}</p>
      </div>
      <div className="text-right text-xs">
        {b.expiryDate && <p className="mb-1 text-brand-muted">{f.day(b.expiryDate)}</p>}
        <ExpiryBadge days={b.daysLeft} />
      </div>
    </li>
  );
}

function Overview({ onStockIn }: { onStockIn: (productId: string) => void }) {
  const { t } = useI18n();
  const f = useFormat();
  const { stock: stockSettings } = useSettingsValue();
  const summary = useInventorySummary(stockSettings.expiryAlertDays);
  const alerts = useInventoryAlerts(stockSettings.expiryAlertDays);
  const s = summary.data;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Coins} label={t('inventory.stat.value')} value={s ? f.money(s.stockValue) : '…'} tone="bg-sky-100 text-sky-800" />
        <StatCard icon={Package} label={t('inventory.stat.products')} value={s ? f.num(s.products) : '…'} tone="bg-slate-100 text-slate-700" />
        <StatCard icon={AlertTriangle} label={t('inventory.stat.low')} value={s ? f.num(s.lowStock) : '…'} tone="bg-amber-50 text-amber-800" />
        <StatCard icon={CalendarClock} label={t('inventory.stat.expiring')} value={s ? `${f.num(s.expiring)} / ${f.num(s.expired)}` : '…'} tone="bg-red-50 text-red-700" />
      </div>
      {alerts.isPending ? (
        <ListSkeleton rows={3} />
      ) : alerts.isError ? null : (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="card p-4" aria-labelledby="al-low">
            <h2 id="al-low" className="mb-2 text-sm font-semibold">{t('inventory.alert.low')}</h2>
            {alerts.data.lowStock.length === 0 ? <p className="py-4 text-sm text-brand-muted">{t('inventory.alert.none')}</p> : (
              <ul className="divide-y divide-slate-100">
                {alerts.data.lowStock.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2.5">
                    <ProductThumb imageId={p.imageId} className="size-9" />
                    <div className="min-w-0 flex-1">
                      <Link to={`/products/${p.id}`} className="block truncate text-sm font-medium hover:underline">{p.name}</Link>
                      <p className="text-xs text-brand-muted">{f.num(p.stockQuantity)} / {f.num(p.minStockLevel)} {t(`unit.${p.unit}`)}</p>
                    </div>
                    <StockBadge p={p} />
                    <button type="button" className="btn-ghost !p-2" aria-label={`${t('inventory.stockIn')}: ${p.name}`} onClick={() => onStockIn(p.id)}><ArrowDown className="size-4" aria-hidden /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card p-4" aria-labelledby="al-exp">
            <h2 id="al-exp" className="mb-2 text-sm font-semibold">{t('inventory.alert.expiring', { days: f.num(alerts.data.days) })}</h2>
            {alerts.data.expiring.length === 0 ? <p className="py-4 text-sm text-brand-muted">{t('inventory.alert.none')}</p> : <ul className="divide-y divide-slate-100">{alerts.data.expiring.map((b) => <BatchRow key={b.id} b={b} />)}</ul>}
          </section>
          <section className="card p-4" aria-labelledby="al-expd">
            <h2 id="al-expd" className="mb-2 text-sm font-semibold">{t('inventory.alert.expired')}</h2>
            {alerts.data.expired.length === 0 ? <p className="py-4 text-sm text-brand-muted">{t('inventory.alert.none')}</p> : <ul className="divide-y divide-slate-100">{alerts.data.expired.map((b) => <BatchRow key={b.id} b={b} />)}</ul>}
          </section>
        </div>
      )}
    </div>
  );
}

function Transactions() {
  const { t, te } = useI18n();
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const q = useTransactions({ type, from, to, page, pageSize: 25 });
  return (
    <div className="space-y-4">
      <div className="card grid gap-3 p-4 sm:grid-cols-3">
        <Sel label={t('common.type')} value={type} onChange={(v) => { setType(v); setPage(1); }}>
          <option value="">{t('common.all')}</option>
          {TX_TYPES.map((x) => <option key={x} value={x}>{t(`tx.${x}`)}</option>)}
        </Sel>
        <label className="block text-xs font-medium text-brand-muted">{t('common.from')}<input type="date" className="input mt-1" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></label>
        <label className="block text-xs font-medium text-brand-muted">{t('common.to')}<input type="date" className="input mt-1" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></label>
      </div>
      {q.isPending ? <ListSkeleton /> : q.isError ? <p role="alert" className="text-sm text-red-700">{te(q.error)}</p> : (
        <div className={q.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
          <TxTable items={q.data.items} />
          <div className="mt-4"><Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} /></div>
        </div>
      )}
    </div>
  );
}

function Batches() {
  const { t, te } = useI18n();
  const f = useFormat();
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const { stock: stockSettings } = useSettingsValue();
  const q = useBatches({ state, days: stockSettings.expiryAlertDays, page, pageSize: 25 });
  return (
    <div className="space-y-4">
      <div className="card p-4 sm:max-w-xs">
        <Sel label={t('common.status')} value={state} onChange={(v) => { setState(v); setPage(1); }}>
          <option value="">{t('common.all')}</option>
          <option value="expiring">{t('products.expiryFilter.soon')}</option>
          <option value="expired">{t('products.expiryFilter.expired')}</option>
        </Sel>
      </div>
      {q.isPending ? <ListSkeleton /> : q.isError ? <p role="alert" className="text-sm text-red-700">{te(q.error)}</p> : q.data.items.length === 0 ? <EmptyState text={t('inventory.noBatches')} /> : (
        <div className={q.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('inventory.f.product')}</th>
                  <th className="px-4 py-3 font-medium">{t('inventory.f.batchNumber')}</th>
                  <th className="px-4 py-3 font-medium">{t('inventory.f.expiryDate')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('inventory.remaining')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {q.data.items.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3"><Link to={`/products/${b.product.id}`} className="font-medium hover:underline">{b.product.name}</Link><span className="block text-xs text-brand-muted">{b.product.sku}</span></td>
                    <td className="px-4 py-3">{b.batchNumber === 'UNALLOCATED' ? <Badge tone="warn">{t('inventory.unallocated')}</Badge> : b.batchNumber}</td>
                    <td className="px-4 py-3">{b.expiryDate ? <span className="inline-flex flex-wrap items-center gap-1.5">{f.day(b.expiryDate)}<ExpiryBadge days={b.daysLeft} /></span> : <span className="text-brand-muted">{t('inventory.noExpiry')}</span>}</td>
                    <td className={`px-4 py-3 text-right font-semibold ${b.quantityRemaining < 0 ? 'text-red-700' : ''}`}>{f.num(b.quantityRemaining)} {t(`unit.${b.product.unit}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} /></div>
        </div>
      )}
    </div>
  );
}

export default function InventoryPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('overview');
  const [stock, setStock] = useState<{ kind: StockKind; productId?: string } | null>(null);
  const tabs: Tab[] = ['overview', 'transactions', 'batches'];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('inventory.title')}</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => setStock({ kind: 'in' })}><ArrowDown className="size-4" aria-hidden />{t('inventory.stockIn')}</button>
          <button type="button" className="btn-ghost border border-slate-200" onClick={() => setStock({ kind: 'out' })}><ArrowUp className="size-4" aria-hidden />{t('inventory.stockOut')}</button>
          <button type="button" className="btn-ghost border border-slate-200" onClick={() => setStock({ kind: 'adjust' })}><SlidersHorizontal className="size-4" aria-hidden />{t('inventory.adjust')}</button>
        </div>
      </div>
      <div role="tablist" aria-label={t('inventory.title')} className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((k) => (
          <button key={k} role="tab" type="button" id={`tab-${k}`} aria-selected={tab === k} aria-controls={`panel-${k}`} onClick={() => setTab(k)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${tab === k ? 'border-brand text-brand-ink' : 'border-transparent text-brand-muted hover:text-brand-ink'}`}>
            {t(`inventory.tab.${k}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'overview' && <Overview onStockIn={(productId) => setStock({ kind: 'in', productId })} />}
        {tab === 'transactions' && <Transactions />}
        {tab === 'batches' && <Batches />}
      </div>
      {stock && <StockModal kind={stock.kind} productId={stock.productId} onClose={() => setStock(null)} />}
    </div>
  );
}
