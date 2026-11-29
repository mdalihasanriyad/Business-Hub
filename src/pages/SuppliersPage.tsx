import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Eye, PackagePlus, Pencil, Plus, Search } from 'lucide-react';
import { Badge, EmptyState, ListSkeleton, PayableAmount } from '../components/ui';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { Sel } from '../components/Sel';
import { useToast } from '../components/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { SupplierFormModal } from '../features/purchasing/SupplierFormModal';
import { useDebounced } from '../hooks/useDebounced';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import { useArchiveSupplier, useSuppliers } from '../services/purchasing';
import type { Supplier, SupplierFilters } from '../types/purchasing';

type Facets = Pick<SupplierFilters, 'status' | 'due' | 'sort' | 'dir'>;
const INITIAL: Facets = { status: '', due: '', sort: 'createdAt', dir: 'desc' };
const SORTS: SupplierFilters['sort'][] = ['createdAt', 'name', 'payableAmount', 'totalPurchased'];

export default function SuppliersPage() {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [facetState, setFacetState] = useState<Facets>(INITIAL);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  const [archiving, setArchiving] = useState<Supplier | null>(null);
  const archive = useArchiveSupplier();
  const list = useSuppliers({ ...facetState, q, page, pageSize: 20 });
  const set = <K extends keyof Facets>(k: K, v: Facets[K]) => {
    setFacetState((s) => ({ ...s, [k]: v }));
    setPage(1);
  };
  const filtered = q !== '' || JSON.stringify(facetState) !== JSON.stringify(INITIAL);
  const isAdmin = user?.role === 'admin';

  const actions = (s: Supplier) => (
    <div className="flex items-center justify-end gap-1">
      <Link to={`/purchases/new?supplierId=${s.id}`} className="btn-ghost !p-2" aria-label={`${t('suppliers.newPurchase')}: ${s.name}`}><PackagePlus className="size-4" aria-hidden /></Link>
      <Link to={`/suppliers/${s.id}`} className="btn-ghost !p-2" aria-label={`${t('common.details')}: ${s.name}`}><Eye className="size-4" aria-hidden /></Link>
      <button type="button" className="btn-ghost !p-2" aria-label={`${t('common.edit')}: ${s.name}`} onClick={() => setEditing(s)}><Pencil className="size-4" aria-hidden /></button>
      {isAdmin && s.status === 'active' && (
        <button type="button" className="btn-ghost !p-2 hover:!text-red-700" aria-label={`${t('customers.archive')}: ${s.name}`} onClick={() => setArchiving(s)}><Archive className="size-4" aria-hidden /></button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('suppliers.title')}</h1>
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden />{t('suppliers.add')}</button>
      </div>

      <section className="card space-y-3 p-4" aria-label={t('common.filters')}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-10" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('suppliers.searchPlaceholder')} aria-label={t('common.search')} />
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Sel label={t('customers.f.status')} value={facetState.status ?? ''} onChange={(v) => set('status', v as Facets['status'])}>
            <option value="">{t('status.active')}</option>
            <option value="archived">{t('status.archived')}</option>
          </Sel>
          <Sel label={t('suppliers.payable')} value={facetState.due ?? ''} onChange={(v) => set('due', v as Facets['due'])}>
            <option value="">{t('common.all')}</option>
            <option value="has">{t('suppliers.filter.has')}</option>
            <option value="none">{t('suppliers.filter.none')}</option>
            <option value="credit">{t('suppliers.filter.credit')}</option>
          </Sel>
          <Sel label={t('common.sortBy')} value={facetState.sort} onChange={(v) => set('sort', v as Facets['sort'])}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`suppliers.sort.${s}`)}</option>)}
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
      ) : list.data.items.length === 0 ? <EmptyState text={filtered ? t('common.noResults') : t('suppliers.empty')} /> : (
        <div className={list.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
          <ul className="space-y-3 md:hidden">
            {list.data.items.map((s) => (
              <li key={s.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/suppliers/${s.id}`} className="block truncate font-semibold hover:underline">{s.name}</Link>
                    <p className="text-xs text-brand-muted">{s.phone}{s.contactPerson && ` · ${s.contactPerson}`}</p>
                  </div>
                  {actions(s)}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{t('suppliers.payable')}: <PayableAmount poisha={s.payableAmount} /></span>
                  <span className="text-brand-muted">{t('suppliers.totalPurchased')}: {f.money(s.totalPurchased)}</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-100 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('suppliers.f.name')}</th>
                  <th className="px-4 py-3 font-medium">{t('suppliers.f.contactPerson')}</th>
                  <th className="px-4 py-3 font-medium">{t('suppliers.f.phone')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('suppliers.totalPurchased')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('suppliers.payable')}</th>
                  <th className="px-4 py-3"><span className="sr-only">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3"><Link to={`/suppliers/${s.id}`} className="font-medium hover:underline">{s.name}</Link>{s.status === 'archived' && <span className="ml-2"><Badge>{t('status.archived')}</Badge></span>}</td>
                    <td className="px-4 py-3">{s.contactPerson || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3">{s.phone}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{f.money(s.totalPurchased)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right"><PayableAmount poisha={s.payableAmount} /></td>
                    <td className="px-4 py-3">{actions(s)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /></div>
        </div>
      )}

      {editing && <SupplierFormModal supplier={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {archiving && (
        <Modal title={t('customers.archive')} onClose={() => setArchiving(null)}>
          <p className="text-sm">{t('suppliers.archiveConfirm', { name: archiving.name })}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setArchiving(null)}>{t('common.cancel')}</button>
            <button type="button" className="btn-primary !bg-red-600 !text-white hover:!bg-red-700" disabled={archive.isPending}
              onClick={async () => {
                try { await archive.mutateAsync(archiving.id); toast.success(t('suppliers.archived')); } catch (e) { toast.error(te(e)); }
                setArchiving(null);
              }}>{t('customers.archive')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
