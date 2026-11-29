import { useMemo, useState } from 'react';
import { Ban, Pencil, Plus, RotateCcw, Search } from 'lucide-react';
import { Badge, EmptyState, ListSkeleton } from '../components/ui';
import { Pagination } from '../components/Pagination';
import { Sel } from '../components/Sel';
import { useToast } from '../components/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { CategoryModal, ExpenseFormModal } from '../features/purchasing/ExpenseModals';
import { useDebounced } from '../hooks/useDebounced';
import { useI18n } from '../i18n/I18nProvider';
import { todayIso, useFormat } from '../lib/format';
import { useExpenseCategories, useExpenseSummary, useExpenses, useVoidExpense } from '../services/purchasing';
import type { Expense, ExpenseCategory, ExpenseFilters } from '../types/purchasing';
import { PAY_METHODS } from '../types/sales';

type Tab = 'list' | 'summary' | 'categories';
type Facets = Pick<ExpenseFilters, 'categoryId' | 'method' | 'from' | 'to' | 'voided' | 'sort' | 'dir'>;
const INITIAL: Facets = { categoryId: '', method: '', from: '', to: '', voided: 'no', sort: 'expenseDate', dir: 'desc' };
const SORTS: ExpenseFilters['sort'][] = ['expenseDate', 'amount', 'createdAt'];

export function useCategoryLabel(cats: ExpenseCategory[]) {
  const { lang } = useI18n();
  return useMemo(() => {
    const m = new Map(cats.map((c) => [c.id, lang === 'bn' && c.nameBn ? c.nameBn : c.name]));
    return (id: string) => m.get(id) ?? '—';
  }, [cats, lang]);
}

function ExpenseList({ categories, label }: { categories: ExpenseCategory[]; label: (id: string) => string }) {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [facetState, setFacetState] = useState<Facets>(INITIAL);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const voidIt = useVoidExpense();
  const active = categories.filter((c) => c.isActive);
  const list = useExpenses({ ...facetState, q, page, pageSize: 20 });
  const set = <K extends keyof Facets>(k: K, v: Facets[K]) => {
    setFacetState((s) => ({ ...s, [k]: v }));
    setPage(1);
  };
  const filtered = q !== '' || JSON.stringify(facetState) !== JSON.stringify(INITIAL);
  const isAdmin = user?.role === 'admin';

  const toggleVoid = async (e: Expense) => {
    try {
      await voidIt.mutateAsync({ id: e.id, restore: e.voided });
      toast.success(t(e.voided ? 'expenses.restored' : 'expenses.voidedMsg'));
    } catch (err) {
      toast.error(te(err));
    }
  };
  const actions = (e: Expense) => (
    <div className="flex items-center justify-end gap-1">
      {!e.voided && <button type="button" className="btn-ghost !p-2" aria-label={`${t('common.edit')}: ${e.description}`} onClick={() => setEditing(e)}><Pencil className="size-4" aria-hidden /></button>}
      {isAdmin && (
        <button type="button" className={`btn-ghost !p-2 ${e.voided ? '' : 'hover:!text-red-700'}`} aria-label={`${t(e.voided ? 'expenses.restore' : 'expenses.void')}: ${e.description}`} onClick={() => void toggleVoid(e)}>
          {e.voided ? <RotateCcw className="size-4" aria-hidden /> : <Ban className="size-4" aria-hidden />}
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden />{t('expenses.add')}</button>
      </div>
      <section className="card space-y-3 p-4" aria-label={t('common.filters')}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-10" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('expenses.searchPlaceholder')} aria-label={t('common.search')} />
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
          <Sel label={t('expenses.f.category')} value={facetState.categoryId ?? ''} onChange={(v) => set('categoryId', v)}>
            <option value="">{t('common.all')}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{label(c.id)}</option>)}
          </Sel>
          <Sel label={t('payment.method')} value={facetState.method ?? ''} onChange={(v) => set('method', v as Facets['method'])}>
            <option value="">{t('common.all')}</option>
            {PAY_METHODS.map((m) => <option key={m} value={m}>{t(`pmethod.${m}`)}</option>)}
          </Sel>
          <label className="block text-xs font-medium text-brand-muted">{t('common.from')}<input type="date" className="input mt-1" value={facetState.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="block text-xs font-medium text-brand-muted">{t('common.to')}<input type="date" className="input mt-1" value={facetState.to} onChange={(e) => set('to', e.target.value)} /></label>
          <Sel label={t('common.sortBy')} value={facetState.sort} onChange={(v) => set('sort', v as Facets['sort'])}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`expenses.sort.${s}`)}</option>)}
          </Sel>
          <Sel label={t('common.order')} value={facetState.dir} onChange={(v) => set('dir', v as Facets['dir'])}>
            <option value="asc">{t('common.asc')}</option>
            <option value="desc">{t('common.desc')}</option>
          </Sel>
          <Sel label={t('common.status')} value={facetState.voided ?? 'no'} onChange={(v) => set('voided', v as Facets['voided'])}>
            <option value="no">{t('status.active')}</option>
            <option value="yes">{t('expenses.voidedLabel')}</option>
          </Sel>
        </div>
        {filtered && <button type="button" className="btn-ghost" onClick={() => { setSearch(''); setFacetState(INITIAL); setPage(1); }}>{t('common.clearFilters')}</button>}
      </section>

      {list.isPending ? <ListSkeleton /> : list.isError ? (
        <div className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-red-700">{te(list.error)}</span>
          <button type="button" className="btn-primary" onClick={() => void list.refetch()}>{t('common.retry')}</button>
        </div>
      ) : list.data.items.length === 0 ? <EmptyState text={filtered ? t('common.noResults') : t('expenses.empty')} /> : (
        <div className={list.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
          <p className="mb-3 text-sm text-brand-muted">{t('expenses.filteredTotal')}: <strong className="text-brand-ink">{f.money(list.data.totalAmount)}</strong></p>
          <ul className="space-y-3 md:hidden">
            {list.data.items.map((e) => (
              <li key={e.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{label(e.categoryId)}{e.voided && <span className="ml-2"><Badge tone="bad">{t('expenses.voidedLabel')}</Badge></span>}</p>
                    <p className="text-sm">{e.description}</p>
                    <p className="text-xs text-brand-muted">{f.day(e.expenseDate)} · {t(`pmethod.${e.paymentMethod}`)}</p>
                  </div>
                  <span className="font-semibold">{f.money(e.amount)}</span>
                </div>
                <div className="mt-2">{actions(e)}</div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-100 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('common.date')}</th>
                  <th className="px-4 py-3 font-medium">{t('expenses.f.category')}</th>
                  <th className="px-4 py-3 font-medium">{t('expenses.f.description')}</th>
                  <th className="px-4 py-3 font-medium">{t('payment.method')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('payment.amount')}</th>
                  <th className="px-4 py-3"><span className="sr-only">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((e) => (
                  <tr key={e.id} className={e.voided ? 'text-slate-400 line-through' : ''}>
                    <td className="whitespace-nowrap px-4 py-3">{f.day(e.expenseDate)}</td>
                    <td className="px-4 py-3">{label(e.categoryId)}</td>
                    <td className="px-4 py-3">{e.description}{e.reference && <span className="block text-xs text-brand-muted">{e.reference}</span>}</td>
                    <td className="px-4 py-3">{t(`pmethod.${e.paymentMethod}`)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{f.money(e.amount)}</td>
                    <td className="px-4 py-3">{actions(e)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /></div>
        </div>
      )}
      {editing && <ExpenseFormModal expense={editing === 'new' ? undefined : editing} categories={active.length ? active : categories} onClose={() => setEditing(null)} />}
    </div>
  );
}

export function Summary({ label }: { label: (id: string) => string }) {
  const { t, te } = useI18n();
  const f = useFormat();
  const today = todayIso();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const q = useExpenseSummary(from, to);
  const max = Math.max(1, ...(q.data?.byCategory.map((c) => c.total) ?? [1]));
  return (
    <div className="space-y-5">
      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:max-w-xl">
        <label className="block text-xs font-medium text-brand-muted">{t('common.from')}<input type="date" className="input mt-1" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="block text-xs font-medium text-brand-muted">{t('common.to')}<input type="date" className="input mt-1" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      {q.isPending ? <ListSkeleton rows={3} /> : q.isError ? <p role="alert" className="text-sm text-red-700">{te(q.error)}</p> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="card p-4"><p className="text-xs text-brand-muted">{t('expenses.summary.total')}</p><p className="mt-1 text-xl font-bold">{f.money(q.data.total)}</p></div>
            <div className="card p-4"><p className="text-xs text-brand-muted">{t('expenses.summary.count')}</p><p className="mt-1 text-xl font-bold">{f.num(q.data.count)}</p></div>
          </div>
          {q.data.byCategory.length === 0 ? <EmptyState text={t('common.noResults')} /> : (
            <div className="grid gap-5 lg:grid-cols-2">
              <section className="card p-5" aria-labelledby="sum-cat">
                <h2 id="sum-cat" className="mb-3 text-sm font-semibold">{t('expenses.summary.byCategory')}</h2>
                <ul className="space-y-3">
                  {q.data.byCategory.map((c) => (
                    <li key={c.categoryId}>
                      <div className="flex items-center justify-between text-sm"><span>{label(c.categoryId)}</span><span className="font-semibold">{f.money(c.total)}</span></div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-sky-50" role="presentation"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(2, Math.round((c.total / max) * 100))}%` }} /></div>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="card p-5" aria-labelledby="sum-mon">
                <h2 id="sum-mon" className="mb-3 text-sm font-semibold">{t('expenses.summary.byMonth')}</h2>
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-brand-muted"><tr><th className="py-2 font-medium">{t('expenses.summary.month')}</th><th className="py-2 text-right font-medium">{t('expenses.summary.count')}</th><th className="py-2 text-right font-medium">{t('payment.amount')}</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {q.data.byMonth.map((m) => (
                      <tr key={m.month}><td className="py-2">{f.month(m.month)}</td><td className="py-2 text-right">{f.num(m.count)}</td><td className="py-2 text-right font-semibold">{f.money(m.total)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Categories({ categories }: { categories: ExpenseCategory[] }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState<ExpenseCategory | 'new' | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><button type="button" className="btn-primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden />{t('expenses.addCategory')}</button></div>
      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-white">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <span className={c.isActive ? '' : 'text-slate-400'}>{c.name}{c.nameBn && <span className="ml-2 text-brand-muted">{c.nameBn}</span>}{!c.isActive && <span className="ml-2"><Badge>{t('status.inactive')}</Badge></span>}</span>
            <button type="button" className="btn-ghost !p-2" aria-label={`${t('common.edit')}: ${c.name}`} onClick={() => setEditing(c)}><Pencil className="size-4" aria-hidden /></button>
          </li>
        ))}
      </ul>
      {editing && <CategoryModal category={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export default function ExpensesPage() {
  const { t, te } = useI18n();
  const [tab, setTab] = useState<Tab>('list');
  const cats = useExpenseCategories(true);
  const categories = cats.data?.items ?? [];
  const label = useCategoryLabel(categories);
  const tabs: Tab[] = ['list', 'summary', 'categories'];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <h1 className="text-2xl font-bold">{t('expenses.title')}</h1>
      <div role="tablist" aria-label={t('expenses.title')} className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((k) => (
          <button key={k} role="tab" type="button" id={`etab-${k}`} aria-selected={tab === k} aria-controls={`epanel-${k}`} onClick={() => setTab(k)}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${tab === k ? 'border-brand text-brand-ink' : 'border-transparent text-brand-muted hover:text-brand-ink'}`}>
            {t(`expenses.tab.${k}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`epanel-${tab}`} aria-labelledby={`etab-${tab}`}>
        {cats.isPending ? <ListSkeleton rows={3} /> : cats.isError ? <p role="alert" className="text-sm text-red-700">{te(cats.error)}</p> : (
          <>
            {tab === 'list' && <ExpenseList categories={categories} label={label} />}
            {tab === 'summary' && <Summary label={label} />}
            {tab === 'categories' && <Categories categories={categories} />}
          </>
        )}
      </div>
    </div>
  );
}
