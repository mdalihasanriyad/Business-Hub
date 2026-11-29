import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { Pagination } from '../components/Pagination';
import { Sel } from '../components/Sel';
import { EmptyState, ListSkeleton } from '../components/ui';
import { useI18n } from '../i18n/I18nProvider';
import { shiftIso, todayIso, useFormat } from '../lib/format';
import { Summary, useCategoryLabel } from './ExpensesPage';
import { useExpenseCategories } from '../services/purchasing';
import { useInventoryReport, useProductSalesReport, useProfitLoss, usePurchaseReport, useSalesReport } from '../services/reports';
import type { Basis } from '../types/reports';

type Tab = 'sales' | 'products' | 'inventory' | 'purchases' | 'expenses' | 'pl';
const TABS: Tab[] = ['sales', 'products', 'inventory', 'purchases', 'expenses', 'pl'];

function useRange() {
  const today = todayIso();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const preset = (k: 'month' | 'last30' | 'year') => {
    setTo(today);
    setFrom(k === 'month' ? `${today.slice(0, 8)}01` : k === 'year' ? `${today.slice(0, 5)}01-01` : shiftIso(today, -29));
  };
  return { from, to, setFrom, setTo, preset };
}

function Filters({ r, basis, setBasis, children }: { r: ReturnType<typeof useRange>; basis?: Basis; setBasis?: (b: Basis) => void; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <section className="card space-y-3 p-4 print:hidden" aria-label={t('common.filters')}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <label className="block text-xs font-medium text-brand-muted">{t('common.from')}<input type="date" className="input mt-1" value={r.from} onChange={(e) => r.setFrom(e.target.value)} /></label>
        <label className="block text-xs font-medium text-brand-muted">{t('common.to')}<input type="date" className="input mt-1" value={r.to} onChange={(e) => r.setTo(e.target.value)} /></label>
        {basis && setBasis && (
          <Sel label={t('reports.basis')} value={basis} onChange={(v) => setBasis(v as Basis)}>
            <option value="billable">{t('reports.basis.billable')}</option>
            <option value="delivered">{t('reports.basis.delivered')}</option>
          </Sel>
        )}
        {children}
      </div>
      <div className="flex flex-wrap gap-2">
        {(['month', 'last30', 'year'] as const).map((k) => <button key={k} type="button" className="btn-ghost border border-slate-200 !py-1.5 text-xs" onClick={() => r.preset(k)}>{t(`reports.preset.${k}`)}</button>)}
      </div>
    </section>
  );
}

function Card({ label, value, tone = '', hint }: { label: string; value: ReactNode; tone?: string; hint?: ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-brand-muted">{label}</p>
      <p className={`mt-1 text-xl font-bold ${tone}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-brand-muted">{hint}</p>}
    </div>
  );
}

function Err({ error }: { error: unknown }) {
  const { te } = useI18n();
  return <p role="alert" className="text-sm text-red-700">{te(error)}</p>;
}
const TH = ({ children, right = false }: { children: ReactNode; right?: boolean }) => <th className={`px-4 py-3 font-medium ${right ? 'text-right' : ''}`}>{children}</th>;
const Wrap = ({ children }: { children: ReactNode }) => <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white"><table className="w-full min-w-[640px] text-left text-sm">{children}</table></div>;
const THEAD = 'bg-sky-50/60 text-xs text-brand-muted';

function SalesTab() {
  const { t } = useI18n();
  const f = useFormat();
  const r = useRange();
  const [basis, setBasis] = useState<Basis>('billable');
  const [granularity, setGranularity] = useState<'day' | 'month' | 'year'>('day');
  const q = useSalesReport({ from: r.from, to: r.to, basis, granularity });
  const label = (p: string) => (granularity === 'day' ? f.day(p) : granularity === 'month' ? f.month(p) : p);
  return (
    <div className="space-y-4">
      <Filters r={r} basis={basis} setBasis={setBasis}>
        <Sel label={t('reports.granularity')} value={granularity} onChange={(v) => setGranularity(v as typeof granularity)}>
          <option value="day">{t('reports.daily')}</option>
          <option value="month">{t('reports.monthly')}</option>
          <option value="year">{t('reports.yearly')}</option>
        </Sel>
      </Filters>
      {q.isPending ? <ListSkeleton rows={4} /> : q.isError ? <Err error={q.error} /> : q.data.rows.length === 0 ? <EmptyState text={t('common.noResults')} /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card label={t('reports.orders')} value={f.num(q.data.totals.orders)} />
            <Card label={t('reports.revenue')} value={f.money(q.data.totals.revenue)} />
            <Card label={t('reports.cogs')} value={f.money(q.data.totals.cogs)} />
            <Card label={t('reports.grossProfit')} value={f.money(q.data.totals.grossProfit)} tone={q.data.totals.grossProfit < 0 ? 'text-red-700' : 'text-emerald-700'} />
          </div>
          <Wrap>
            <thead className={THEAD}><tr><TH>{t('reports.period')}</TH><TH right>{t('reports.orders')}</TH><TH right>{t('reports.revenue')}</TH><TH right>{t('reports.deliveryIncluded')}</TH><TH right>{t('reports.cogs')}</TH><TH right>{t('reports.grossProfit')}</TH></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {q.data.rows.map((x) => (
                <tr key={x.period}><td className="px-4 py-3 font-medium">{label(x.period)}</td><td className="px-4 py-3 text-right">{f.num(x.orders)}</td><td className="px-4 py-3 text-right font-semibold">{f.money(x.revenue)}</td><td className="px-4 py-3 text-right text-brand-muted">{f.money(x.delivery)}</td><td className="px-4 py-3 text-right">{f.money(x.cogs)}</td><td className={`px-4 py-3 text-right font-semibold ${x.grossProfit < 0 ? 'text-red-700' : ''}`}>{f.money(x.grossProfit)}</td></tr>
              ))}
            </tbody>
            <tfoot className="border-t border-slate-200 bg-sky-50/40 font-bold">
              <tr><td className="px-4 py-3">{t('reports.total')}</td><td className="px-4 py-3 text-right">{f.num(q.data.totals.orders)}</td><td className="px-4 py-3 text-right">{f.money(q.data.totals.revenue)}</td><td className="px-4 py-3 text-right">{f.money(q.data.totals.delivery)}</td><td className="px-4 py-3 text-right">{f.money(q.data.totals.cogs)}</td><td className="px-4 py-3 text-right">{f.money(q.data.totals.grossProfit)}</td></tr>
            </tfoot>
          </Wrap>
        </>
      )}
    </div>
  );
}

function ProductsTab() {
  const { t } = useI18n();
  const f = useFormat();
  const r = useRange();
  const [basis, setBasis] = useState<Basis>('billable');
  const [sort, setSort] = useState('revenue');
  const q = useProductSalesReport({ from: r.from, to: r.to, basis, sort });
  return (
    <div className="space-y-4">
      <Filters r={r} basis={basis} setBasis={setBasis}>
        <Sel label={t('common.sortBy')} value={sort} onChange={setSort}>
          <option value="revenue">{t('reports.revenue')}</option>
          <option value="quantity">{t('reports.quantity')}</option>
          <option value="profit">{t('reports.profit')}</option>
        </Sel>
      </Filters>
      <p className="text-xs text-brand-muted">{t('reports.productNote')}</p>
      {q.isPending ? <ListSkeleton rows={4} /> : q.isError ? <Err error={q.error} /> : q.data.items.length === 0 ? <EmptyState text={t('common.noResults')} /> : (
        <Wrap>
          <thead className={THEAD}><tr><TH>{t('inventory.f.product')}</TH><TH right>{t('reports.quantity')}</TH><TH right>{t('reports.orders')}</TH><TH right>{t('reports.revenue')}</TH><TH right>{t('reports.cogs')}</TH><TH right>{t('reports.profit')}</TH></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {q.data.items.map((x) => (
              <tr key={x.productId}><td className="px-4 py-3"><Link to={`/products/${x.productId}`} className="font-medium hover:underline">{x.name}</Link><span className="block text-xs text-brand-muted">{x.sku}</span></td><td className="px-4 py-3 text-right">{f.num(x.quantity)}</td><td className="px-4 py-3 text-right">{f.num(x.orders)}</td><td className="px-4 py-3 text-right font-semibold">{f.money(x.revenue)}</td><td className="px-4 py-3 text-right">{f.money(x.cogs)}</td><td className={`px-4 py-3 text-right font-semibold ${x.profit < 0 ? 'text-red-700' : ''}`}>{f.money(x.profit)}</td></tr>
            ))}
          </tbody>
          <tfoot className="border-t border-slate-200 bg-sky-50/40 font-bold"><tr><td className="px-4 py-3">{t('reports.total')}</td><td className="px-4 py-3 text-right">{f.num(q.data.totals.quantity)}</td><td /><td className="px-4 py-3 text-right">{f.money(q.data.totals.revenue)}</td><td className="px-4 py-3 text-right">{f.money(q.data.totals.cogs)}</td><td className="px-4 py-3 text-right">{f.money(q.data.totals.profit)}</td></tr></tfoot>
        </Wrap>
      )}
    </div>
  );
}

function InventoryTab() {
  const { t } = useI18n();
  const f = useFormat();
  const [stock, setStock] = useState('all');
  const [sort, setSort] = useState('costValue');
  const [page, setPage] = useState(1);
  const q = useInventoryReport({ stock, sort, page, pageSize: 25 });
  return (
    <div className="space-y-4">
      <section className="card grid gap-3 p-4 sm:grid-cols-2 lg:max-w-xl print:hidden">
        <Sel label={t('products.f.stock')} value={stock} onChange={(v) => { setStock(v); setPage(1); }}>
          <option value="all">{t('common.all')}</option>
          <option value="low">{t('products.stockFilter.low')}</option>
          <option value="out">{t('products.stockFilter.out')}</option>
        </Sel>
        <Sel label={t('common.sortBy')} value={sort} onChange={(v) => { setSort(v); setPage(1); }}>
          <option value="costValue">{t('reports.costValue')}</option>
          <option value="stock">{t('products.f.stock')}</option>
          <option value="name">{t('products.f.name')}</option>
        </Sel>
      </section>
      {q.isPending ? <ListSkeleton rows={4} /> : q.isError ? <Err error={q.error} /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card label={t('inventory.stat.products')} value={f.num(q.data.totals.products)} />
            <Card label={t('reports.units')} value={f.num(q.data.totals.units)} />
            <Card label={t('reports.costValue')} value={f.money(q.data.totals.costValue)} />
            <Card label={t('reports.retailValue')} value={f.money(q.data.totals.retailValue)} hint={t('reports.lowOut', { low: f.num(q.data.totals.lowStock), out: f.num(q.data.totals.outOfStock) })} />
          </div>
          {q.data.items.length === 0 ? <EmptyState text={t('common.noResults')} /> : (
            <div className={q.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
              <Wrap>
                <thead className={THEAD}><tr><TH>{t('inventory.f.product')}</TH><TH right>{t('products.f.stock')}</TH><TH right>{t('products.f.minStock')}</TH><TH right>{t('products.f.purchasePrice')}</TH><TH right>{t('reports.costValue')}</TH><TH right>{t('reports.retailValue')}</TH></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {q.data.items.map((p) => (
                    <tr key={p.id}><td className="px-4 py-3"><Link to={`/products/${p.id}`} className="font-medium hover:underline">{p.name}</Link><span className="block text-xs text-brand-muted">{p.sku}</span></td><td className={`px-4 py-3 text-right ${p.stockQuantity <= p.minStockLevel ? 'font-semibold text-amber-700' : ''}`}>{f.num(p.stockQuantity)} {t(`unit.${p.unit}`)}</td><td className="px-4 py-3 text-right">{f.num(p.minStockLevel)}</td><td className="px-4 py-3 text-right">{f.money(p.purchasePrice)}</td><td className="px-4 py-3 text-right font-semibold">{f.money(p.costValue)}</td><td className="px-4 py-3 text-right">{f.money(p.retailValue)}</td></tr>
                  ))}
                </tbody>
              </Wrap>
              <div className="mt-4 print:hidden"><Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} /></div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PurchasesTab() {
  const { t } = useI18n();
  const f = useFormat();
  const r = useRange();
  const q = usePurchaseReport({ from: r.from, to: r.to });
  return (
    <div className="space-y-4">
      <Filters r={r} />
      {q.isPending ? <ListSkeleton rows={4} /> : q.isError ? <Err error={q.error} /> : q.data.totals.count === 0 ? <EmptyState text={t('common.noResults')} /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card label={t('reports.purchasesCount')} value={f.num(q.data.totals.count)} />
            <Card label={t('orders.total')} value={f.money(q.data.totals.total)} />
            <Card label={t('orders.summary.paid')} value={f.money(q.data.totals.paid)} />
            <Card label={t('orders.summary.due')} value={f.money(q.data.totals.due)} tone={q.data.totals.due > 0 ? 'text-red-700' : ''} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Wrap>
              <thead className={THEAD}><tr><TH>{t('purchases.f.supplier')}</TH><TH right>{t('reports.purchasesCount')}</TH><TH right>{t('orders.total')}</TH><TH right>{t('orders.summary.due')}</TH></tr></thead>
              <tbody className="divide-y divide-slate-100">{q.data.bySupplier.map((s) => <tr key={s.supplierId}><td className="px-4 py-3"><Link to={`/suppliers/${s.supplierId}`} className="font-medium hover:underline">{s.name}</Link></td><td className="px-4 py-3 text-right">{f.num(s.count)}</td><td className="px-4 py-3 text-right font-semibold">{f.money(s.total)}</td><td className="px-4 py-3 text-right">{f.money(s.due)}</td></tr>)}</tbody>
            </Wrap>
            <Wrap>
              <thead className={THEAD}><tr><TH>{t('expenses.summary.month')}</TH><TH right>{t('reports.purchasesCount')}</TH><TH right>{t('orders.total')}</TH><TH right>{t('orders.summary.due')}</TH></tr></thead>
              <tbody className="divide-y divide-slate-100">{q.data.byMonth.map((m) => <tr key={m.month}><td className="px-4 py-3 font-medium">{f.month(m.month)}</td><td className="px-4 py-3 text-right">{f.num(m.count)}</td><td className="px-4 py-3 text-right font-semibold">{f.money(m.total)}</td><td className="px-4 py-3 text-right">{f.money(m.due)}</td></tr>)}</tbody>
            </Wrap>
          </div>
        </>
      )}
    </div>
  );
}

function ExpensesTab() {
  const cats = useExpenseCategories(true);
  const label = useCategoryLabel(cats.data?.items ?? []);
  return <Summary label={label} />;
}

function ProfitLossTab() {
  const { t } = useI18n();
  const f = useFormat();
  const r = useRange();
  const [basis, setBasis] = useState<Basis>('billable');
  const q = useProfitLoss({ from: r.from, to: r.to, basis });
  const cats = useExpenseCategories(true);
  const label = useCategoryLabel(cats.data?.items ?? []);
  const sign = (n: number) => (n < 0 ? 'text-red-700' : 'text-emerald-700');
  return (
    <div className="space-y-4">
      <Filters r={r} basis={basis} setBasis={setBasis} />
      {q.isPending ? <ListSkeleton rows={4} /> : q.isError ? <Err error={q.error} /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card label={t('reports.revenue')} value={f.money(q.data.revenue)} hint={t('reports.ordersHint', { n: f.num(q.data.orders), delivery: f.money(q.data.deliveryCharges) })} />
            <Card label={t('reports.cogs')} value={f.money(q.data.cogs)} />
            <Card label={t('reports.grossProfit')} value={f.money(q.data.grossProfit)} tone={sign(q.data.grossProfit)} hint={q.data.grossMarginPct === null ? undefined : t('reports.margin', { pct: f.num(q.data.grossMarginPct) })} />
            <Card label={t('reports.expenses')} value={f.money(q.data.expenses)} />
            <Card label={t('reports.netProfit')} value={f.money(q.data.estimatedNetProfit)} tone={sign(q.data.estimatedNetProfit)} hint={t('reports.estimated')} />
          </div>
          <aside className="rounded-2xl bg-sky-50 p-4 text-xs leading-relaxed text-sky-900">
            <p className="font-semibold">{t('reports.definitions')}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>{t('reports.def.revenue')}</li>
              <li>{t('reports.def.gross')}</li>
              <li>{t('reports.def.net')}</li>
              <li>{t('reports.def.purchases', { amount: f.money(q.data.stockPurchased) })}</li>
            </ul>
          </aside>
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <Wrap>
              <thead className={THEAD}><tr><TH>{t('expenses.summary.month')}</TH><TH right>{t('reports.revenue')}</TH><TH right>{t('reports.cogs')}</TH><TH right>{t('reports.grossProfit')}</TH><TH right>{t('reports.expenses')}</TH><TH right>{t('reports.netProfit')}</TH></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {q.data.byMonth.map((m) => <tr key={m.month}><td className="px-4 py-3 font-medium">{f.month(m.month)}</td><td className="px-4 py-3 text-right">{f.money(m.revenue)}</td><td className="px-4 py-3 text-right">{f.money(m.cogs)}</td><td className="px-4 py-3 text-right">{f.money(m.grossProfit)}</td><td className="px-4 py-3 text-right">{f.money(m.expenses)}</td><td className={`px-4 py-3 text-right font-semibold ${sign(m.netProfit)}`}>{f.money(m.netProfit)}</td></tr>)}
              </tbody>
            </Wrap>
            <section className="card p-5">
              <h2 className="mb-3 text-sm font-semibold">{t('expenses.summary.byCategory')}</h2>
              {q.data.expensesByCategory.length === 0 ? <p className="text-sm text-brand-muted">{t('common.noResults')}</p> : (
                <ul className="space-y-2 text-sm">{q.data.expensesByCategory.map((c) => <li key={c.categoryId} className="flex justify-between"><span>{label(c.categoryId)}</span><span className="font-semibold">{f.money(c.total)}</span></li>)}</ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default function ReportsPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('pl');
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('reports.title')}</h1>
        <button type="button" className="btn-ghost border border-slate-200 print:hidden" onClick={() => window.print()}><Printer className="size-4" aria-hidden />{t('invoice.print')}</button>
      </div>
      <div role="tablist" aria-label={t('reports.title')} className="flex gap-1 overflow-x-auto border-b border-slate-200 print:hidden">
        {TABS.map((k) => (
          <button key={k} role="tab" type="button" id={`rtab-${k}`} aria-selected={tab === k} aria-controls={`rpanel-${k}`} onClick={() => setTab(k)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${tab === k ? 'border-brand text-brand-ink' : 'border-transparent text-brand-muted hover:text-brand-ink'}`}>
            {t(`reports.tab.${k}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`rpanel-${tab}`} aria-labelledby={`rtab-${tab}`}>
        {tab === 'sales' && <SalesTab />}
        {tab === 'products' && <ProductsTab />}
        {tab === 'inventory' && <InventoryTab />}
        {tab === 'purchases' && <PurchasesTab />}
        {tab === 'expenses' && <ExpensesTab />}
        {tab === 'pl' && <ProfitLossTab />}
      </div>
    </div>
  );
}
