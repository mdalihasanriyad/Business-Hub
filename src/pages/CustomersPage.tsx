import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Eye, Pencil, Plus, Search, ShoppingCart } from 'lucide-react';
import { Badge, DueAmount, EmptyState, ListSkeleton } from '../components/ui';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { Sel } from '../components/Sel';
import { useToast } from '../components/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { CustomerFormModal } from '../features/sales/CustomerFormModal';
import { useDebounced } from '../hooks/useDebounced';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import { useArchiveCustomer, useCustomers, useDistricts } from '../services/sales';
import type { Customer, CustomerFilters } from '../types/sales';

type Facets = Pick<CustomerFilters, 'district' | 'status' | 'due' | 'sort' | 'dir'>;
const INITIAL: Facets = { district: '', status: '', due: '', sort: 'createdAt', dir: 'desc' };
const SORTS: CustomerFilters['sort'][] = ['createdAt', 'name', 'dueAmount', 'totalPurchase'];

export default function CustomersPage() {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [facetState, setFacetState] = useState<Facets>(INITIAL);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);
  const [archiving, setArchiving] = useState<Customer | null>(null);
  const districts = useDistricts();
  const archive = useArchiveCustomer();
  const list = useCustomers({ ...facetState, q, page, pageSize: 20 });
  const set = <K extends keyof Facets>(k: K, v: Facets[K]) => {
    setFacetState((s) => ({ ...s, [k]: v }));
    setPage(1);
  };
  const filtered = q !== '' || JSON.stringify(facetState) !== JSON.stringify(INITIAL);
  const isAdmin = user?.role === 'admin';

  const actions = (c: Customer) => (
    <div className="flex items-center justify-end gap-1">
      <Link to={`/orders/new?customerId=${c.id}`} className="btn-ghost !p-2" aria-label={`${t('customers.newOrder')}: ${c.name}`}><ShoppingCart className="size-4" aria-hidden /></Link>
      <Link to={`/customers/${c.id}`} className="btn-ghost !p-2" aria-label={`${t('common.details')}: ${c.name}`}><Eye className="size-4" aria-hidden /></Link>
      <button type="button" className="btn-ghost !p-2" aria-label={`${t('common.edit')}: ${c.name}`} onClick={() => setEditing(c)}><Pencil className="size-4" aria-hidden /></button>
      {isAdmin && c.status === 'active' && (
        <button type="button" className="btn-ghost !p-2 hover:!text-red-700" aria-label={`${t('customers.archive')}: ${c.name}`} onClick={() => setArchiving(c)}><Archive className="size-4" aria-hidden /></button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('customers.title')}</h1>
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden />{t('customers.add')}</button>
      </div>

      <section className="card space-y-3 p-4" aria-label={t('common.filters')}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-10" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('customers.searchPlaceholder')} aria-label={t('common.search')} />
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Sel label={t('customers.f.district')} value={facetState.district ?? ''} onChange={(v) => set('district', v)}>
            <option value="">{t('common.all')}</option>
            {districts.data?.districts.map((d) => <option key={d} value={d}>{d}</option>)}
          </Sel>
          <Sel label={t('customers.f.status')} value={facetState.status ?? ''} onChange={(v) => set('status', v as Facets['status'])}>
            <option value="">{t('status.active')}</option>
            <option value="archived">{t('status.archived')}</option>
          </Sel>
          <Sel label={t('customers.due')} value={facetState.due ?? ''} onChange={(v) => set('due', v as Facets['due'])}>
            <option value="">{t('common.all')}</option>
            <option value="has">{t('customers.filter.has')}</option>
            <option value="none">{t('customers.filter.none')}</option>
            <option value="credit">{t('customers.filter.credit')}</option>
          </Sel>
          <Sel label={t('common.sortBy')} value={facetState.sort} onChange={(v) => set('sort', v as Facets['sort'])}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`customers.sort.${s}`)}</option>)}
          </Sel>
          <Sel label={t('common.order')} value={facetState.dir} onChange={(v) => set('dir', v as Facets['dir'])}>
            <option value="asc">{t('common.asc')}</option>
            <option value="desc">{t('common.desc')}</option>
          </Sel>
        </div>
        {filtered && <button type="button" className="btn-ghost" onClick={() => { setSearch(''); setFacetState(INITIAL); setPage(1); }}>{t('common.clearFilters')}</button>}
      </section>

      {list.isPending ? <ListSkeleton /> : list.isError ? (
        <div className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-red-700">{te(list.error)}</span>
          <button type="button" className="btn-primary" onClick={() => void list.refetch()}>{t('common.retry')}</button>
        </div>
      ) : list.data.items.length === 0 ? <EmptyState text={filtered ? t('common.noResults') : t('customers.empty')} /> : (
        <div className={list.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
          <ul className="space-y-3 md:hidden">
            {list.data.items.map((c) => (
              <li key={c.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/customers/${c.id}`} className="block truncate font-semibold hover:underline">{c.name}</Link>
                    <p className="text-xs text-brand-muted">{c.phone}{c.district && ` · ${c.district}`}</p>
                  </div>
                  {actions(c)}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{t('customers.due')}: <DueAmount poisha={c.dueAmount} /></span>
                  <span className="text-brand-muted">{t('customers.totalPurchase')}: {f.money(c.totalPurchase)}</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-100 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('customers.f.name')}</th>
                  <th className="px-4 py-3 font-medium">{t('customers.f.phone')}</th>
                  <th className="px-4 py-3 font-medium">{t('customers.f.district')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('customers.totalPurchase')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('customers.due')}</th>
                  <th className="px-4 py-3"><span className="sr-only">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3"><Link to={`/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link>{c.status === 'archived' && <span className="ml-2"><Badge>{t('status.archived')}</Badge></span>}</td>
                    <td className="whitespace-nowrap px-4 py-3">{c.phone}</td>
                    <td className="px-4 py-3">{c.district || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{f.money(c.totalPurchase)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right"><DueAmount poisha={c.dueAmount} /></td>
                    <td className="px-4 py-3">{actions(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /></div>
        </div>
      )}

      {editing && <CustomerFormModal customer={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {archiving && (
        <Modal title={t('customers.archive')} onClose={() => setArchiving(null)}>
          <p className="text-sm">{t('customers.archiveConfirm', { name: archiving.name })}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setArchiving(null)}>{t('common.cancel')}</button>
            <button type="button" className="btn-primary !bg-red-600 !text-white hover:!bg-red-700" disabled={archive.isPending}
              onClick={async () => {
                try { await archive.mutateAsync(archiving.id); toast.success(t('customers.archived')); setArchiving(null); } catch (e) { toast.error(te(e)); setArchiving(null); }
              }}>{t('customers.archive')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
