import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Coins, Package, PiggyBank, Receipt, ShoppingCart, TrendingUp, Wallet } from 'lucide-react';
import { SalesChart } from '../components/SalesChart';
import { StatCard } from '../components/StatCard';
import { EmptyState, ExpiryBadge, ListSkeleton, OrderStatusBadge, ProductThumb, StockBadge } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import { useDashboard } from '../services/reports';
import { ORDER_STATUSES } from '../types/sales';

export default function DashboardPage() {
  const { t, te } = useI18n();
  const f = useFormat();
  const { user } = useAuth();
  const q = useDashboard();
  if (!user) return null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">{t('dashboard.welcome', { name: user.name })}</h1>
        <p className="mt-1 text-sm text-brand-muted">{q.data ? f.day(q.data.today) : t('dashboard.subtitle')}</p>
      </header>

      {q.isPending ? <ListSkeleton rows={6} /> : q.isError ? (
        <div className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span role="alert" className="text-red-700">{te(q.error)}</span>
          <button type="button" className="btn-primary" onClick={() => void q.refetch()}>{t('common.retry')}</button>
        </div>
      ) : (
        <DashboardBody d={q.data} />
      )}
    </div>
  );
}

function DashboardBody({ d }: { d: NonNullable<ReturnType<typeof useDashboard>['data']> }) {
  const { t } = useI18n();
  const f = useFormat();
  const fin = d.financials;
  const maxStatus = Math.max(1, ...ORDER_STATUSES.map((s) => d.orders.byStatus[s] ?? 0));

  return (
    <>
      <section aria-label={t('dashboard.overview')} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <StatCard icon={Coins} tone="bg-sky-100 text-sky-800" label={t('dashboard.todaySales')} value={f.money(d.todaySales.total)} hint={t('dashboard.ordersCount', { n: f.num(d.todaySales.orders) })} />
        <StatCard icon={ShoppingCart} tone="bg-slate-100 text-slate-700" label={t('dashboard.totalOrders')} value={f.num(d.orders.total)} to="/orders" />
        <StatCard icon={Clock} tone="bg-amber-50 text-amber-800" label={t('dashboard.pendingOrders')} value={f.num(d.orders.pending)} to="/orders?status=pending" />
        <StatCard icon={CheckCircle2} tone="bg-emerald-50 text-emerald-800" label={t('dashboard.deliveredOrders')} value={f.num(d.orders.delivered)} />
        <StatCard icon={Package} tone="bg-slate-100 text-slate-700" label={t('dashboard.totalProducts')} value={f.num(d.products.total)} to="/products" />
        {fin && <StatCard icon={PiggyBank} tone="bg-sky-100 text-sky-800" label={t('dashboard.stockValue')} value={f.money(fin.stockValue)} />}
        <StatCard icon={AlertTriangle} tone="bg-amber-50 text-amber-800" label={t('dashboard.lowStock')} value={f.num(d.products.lowStock)} to="/inventory" />
        <StatCard icon={CalendarClock} tone="bg-red-50 text-red-700" label={t('dashboard.expiring')} value={f.num(d.products.expiring)} hint={t('dashboard.expiredHint', { n: f.num(d.products.expired) })} to="/inventory" />
        {fin && (
          <>
            <StatCard icon={TrendingUp} tone="bg-emerald-50 text-emerald-800" label={t('dashboard.monthRevenue')} value={f.money(fin.monthRevenue)} hint={t('dashboard.grossHint', { amount: f.money(fin.monthGrossProfit) })} />
            <StatCard icon={Receipt} tone="bg-red-50 text-red-700" label={t('dashboard.monthExpenses')} value={f.money(fin.monthExpenses)} to="/expenses" />
            <StatCard icon={Wallet} tone={fin.estimatedProfit >= 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'} label={t('dashboard.estimatedProfit')} value={f.money(fin.estimatedProfit)} hint={t('dashboard.profitHint')} to="/reports" />
          </>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <section className="card p-5" aria-labelledby="dash-chart">
          <h2 id="dash-chart" className="mb-4 text-sm font-semibold">{t('dashboard.salesChart')}</h2>
          <SalesChart data={d.salesChart} />
        </section>
        <section className="card p-5" aria-labelledby="dash-status">
          <h2 id="dash-status" className="mb-4 text-sm font-semibold">{t('dashboard.orderStats')}</h2>
          <ul className="space-y-3">
            {ORDER_STATUSES.map((s) => {
              const n = d.orders.byStatus[s] ?? 0;
              return (
                <li key={s}>
                  <div className="flex items-center justify-between text-sm"><span>{t(`ostatus.${s}`)}</span><span className="font-semibold">{f.num(n)}</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sky-50" role="presentation"><div className="h-full rounded-full bg-brand" style={{ width: `${n === 0 ? 0 : Math.max(3, Math.round((n / maxStatus) * 100))}%` }} /></div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="card p-5" aria-labelledby="dash-recent">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="dash-recent" className="text-sm font-semibold">{t('dashboard.recentOrders')}</h2>
          <Link to="/orders" className="text-sm font-medium text-sky-800 hover:underline">{t('dashboard.viewAll')}</Link>
        </div>
        {d.recentOrders.length === 0 ? <EmptyState text={t('orders.empty')} /> : (
          <ul className="divide-y divide-slate-100">
            {d.recentOrders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0">
                  <Link to={`/orders/${o.id}`} className="font-medium text-sky-800 hover:underline">{o.orderNo}</Link>
                  <span className="ml-2 text-brand-muted">{o.customer.name}</span>
                </span>
                <span className="flex items-center gap-3"><OrderStatusBadge status={o.status} /><span className="w-28 text-right font-semibold">{f.money(o.total)}</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5" aria-labelledby="dash-low">
          <h2 id="dash-low" className="mb-3 text-sm font-semibold">{t('inventory.alert.low')}</h2>
          {d.lowStock.length === 0 ? <p className="py-3 text-sm text-brand-muted">{t('inventory.alert.none')}</p> : (
            <ul className="divide-y divide-slate-100">
              {d.lowStock.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2.5">
                  <ProductThumb imageId={p.imageId} className="size-9" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/products/${p.id}`} className="block truncate text-sm font-medium hover:underline">{p.name}</Link>
                    <p className="text-xs text-brand-muted">{f.num(p.stockQuantity)} / {f.num(p.minStockLevel)} {t(`unit.${p.unit}`)}</p>
                  </div>
                  <StockBadge p={p} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card p-5" aria-labelledby="dash-exp">
          <h2 id="dash-exp" className="mb-3 text-sm font-semibold">{t('dashboard.expiryAlerts', { days: f.num(d.expiryDays) })}</h2>
          {d.expired.length + d.expiring.length === 0 ? <p className="py-3 text-sm text-brand-muted">{t('inventory.alert.none')}</p> : (
            <ul className="divide-y divide-slate-100">
              {[...d.expired, ...d.expiring].map((b) => (
                <li key={b.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link to={`/products/${b.product.id}`} className="block truncate text-sm font-medium hover:underline">{b.product.name}</Link>
                    <p className="text-xs text-brand-muted">{b.batchNumber === 'UNALLOCATED' ? t('inventory.unallocated') : b.batchNumber} · {f.num(b.quantityRemaining)} {t(`unit.${b.product.unit}`)}{b.expiryDate && ` · ${f.day(b.expiryDate)}`}</p>
                  </div>
                  <ExpiryBadge days={b.daysLeft} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
