import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, Plus, Printer, Search, X } from 'lucide-react';
import { EmptyState, ListSkeleton, OrderStatusBadge, PayStatusBadge } from '../components/ui';
import { Pagination } from '../components/Pagination';
import { Sel } from '../components/Sel';
import { useDebounced } from '../hooks/useDebounced';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import { useOrders } from '../services/sales';
import { ORDER_STATUSES, SOURCES, type Order, type OrderFilters, type OrderStatus } from '../types/sales';

type Facets = Pick<OrderFilters, 'status' | 'source' | 'paymentStatus' | 'from' | 'to' | 'sort' | 'dir'>;
const INITIAL: Facets = { status: '', source: '', paymentStatus: '', from: '', to: '', sort: 'createdAt', dir: 'desc' };
const SORTS: OrderFilters['sort'][] = ['createdAt', 'orderDate', 'total', 'orderNo'];

export default function OrdersPage() {
  const { t, te } = useI18n();
  const f = useFormat();
  const [sp, setSp] = useSearchParams();
  const customerId = sp.get('customerId') ?? undefined;
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  // the dashboard links here with ?status=pending
  const [facetState, setFacetState] = useState<Facets>(() => {
    const s = sp.get('status') as OrderStatus | null;
    return { ...INITIAL, status: s && ORDER_STATUSES.includes(s) ? s : '' };
  });
  const [page, setPage] = useState(1);
  const list = useOrders({ ...facetState, q, customerId, page, pageSize: 20 });
  const set = <K extends keyof Facets>(k: K, v: Facets[K]) => {
    setFacetState((s) => ({ ...s, [k]: v }));
    setPage(1);
  };
  const filtered = q !== '' || !!customerId || JSON.stringify(facetState) !== JSON.stringify(INITIAL);

  const actions = (o: Order) => (
    <div className="flex items-center justify-end gap-1">
      <Link to={`/orders/${o.id}`} className="btn-ghost !p-2" aria-label={`${t('common.details')}: ${o.orderNo}`}><Eye className="size-4" aria-hidden /></Link>
      <Link to={`/orders/${o.id}/invoice`} className="btn-ghost !p-2" aria-label={`${t('orders.printInvoice')}: ${o.orderNo}`}><Printer className="size-4" aria-hidden /></Link>
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('orders.title')}</h1>
        <Link to={customerId ? `/orders/new?customerId=${customerId}` : '/orders/new'} className="btn-primary"><Plus className="size-4" aria-hidden />{t('orders.add')}</Link>
      </div>

      <section className="card space-y-3 p-4" aria-label={t('common.filters')}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-10" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('orders.searchPlaceholder')} aria-label={t('common.search')} />
        </div>
        {customerId && (
          <button type="button" className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900" onClick={() => setSp({})}>
            {t('orders.filteredByCustomer')} <X className="size-3" aria-hidden />
          </button>
        )}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
          <Sel label={t('common.status')} value={facetState.status ?? ''} onChange={(v) => set('status', v as Facets['status'])}>
            <option value="">{t('common.all')}</option>
            {ORDER_STATUSES.map((s) => <option key={s} value={s}>{t(`ostatus.${s}`)}</option>)}
          </Sel>
          <Sel label={t('orders.f.source')} value={facetState.source ?? ''} onChange={(v) => set('source', v as Facets['source'])}>
            <option value="">{t('common.all')}</option>
            {SOURCES.map((s) => <option key={s} value={s}>{t(`osource.${s}`)}</option>)}
          </Sel>
          <Sel label={t('orders.payment')} value={facetState.paymentStatus ?? ''} onChange={(v) => set('paymentStatus', v as Facets['paymentStatus'])}>
            <option value="">{t('common.all')}</option>
            {(['unpaid', 'partial', 'paid'] as const).map((s) => <option key={s} value={s}>{t(`pstatus.${s}`)}</option>)}
          </Sel>
          <label className="block text-xs font-medium text-brand-muted">{t('common.from')}<input type="date" className="input mt-1" value={facetState.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="block text-xs font-medium text-brand-muted">{t('common.to')}<input type="date" className="input mt-1" value={facetState.to} onChange={(e) => set('to', e.target.value)} /></label>
          <Sel label={t('common.sortBy')} value={facetState.sort} onChange={(v) => set('sort', v as Facets['sort'])}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`orders.sort.${s}`)}</option>)}
          </Sel>
          <Sel label={t('common.order')} value={facetState.dir} onChange={(v) => set('dir', v as Facets['dir'])}>
            <option value="asc">{t('common.asc')}</option>
            <option value="desc">{t('common.desc')}</option>
          </Sel>
        </div>
        {filtered && <button type="button" className="btn-ghost" onClick={() => { setSearch(''); setFacetState(INITIAL); setSp({}); setPage(1); }}>{t('common.clearFilters')}</button>}
      </section>

      {list.isPending ? <ListSkeleton /> : list.isError ? (
        <div className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-red-700">{te(list.error)}</span>
          <button type="button" className="btn-primary" onClick={() => void list.refetch()}>{t('common.retry')}</button>
        </div>
      ) : list.data.items.length === 0 ? <EmptyState text={filtered ? t('common.noResults') : t('orders.empty')} /> : (
        <div className={list.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
          <ul className="space-y-3 md:hidden">
            {list.data.items.map((o) => (
              <li key={o.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/orders/${o.id}`} className="font-semibold text-sky-800 hover:underline">{o.orderNo}</Link>
                    <p className="truncate text-sm">{o.customer.name}</p>
                    <p className="text-xs text-brand-muted">{f.day(o.orderDate)} · {t(`osource.${o.source}`)}</p>
                  </div>
                  {actions(o)}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex gap-1.5"><OrderStatusBadge status={o.status} /><PayStatusBadge status={o.paymentStatus} /></span>
                  <span className="font-semibold">{f.money(o.total)}</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-100 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('orders.orderNo')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.date')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.f.customer')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.f.source')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.status')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.payment')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.total')}</th>
                  <th className="px-4 py-3"><span className="sr-only">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap px-4 py-3"><Link to={`/orders/${o.id}`} className="font-medium text-sky-800 hover:underline">{o.orderNo}</Link></td>
                    <td className="whitespace-nowrap px-4 py-3">{f.day(o.orderDate)}</td>
                    <td className="px-4 py-3">{o.customer.name}<span className="block text-xs text-brand-muted">{o.customer.phone}</span></td>
                    <td className="px-4 py-3">{t(`osource.${o.source}`)}</td>
                    <td className="px-4 py-3"><OrderStatusBadge status={o.status} /></td>
                    <td className="px-4 py-3"><PayStatusBadge status={o.paymentStatus} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{f.money(o.total)}</td>
                    <td className="px-4 py-3">{actions(o)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /></div>
        </div>
      )}
    </div>
  );
}
