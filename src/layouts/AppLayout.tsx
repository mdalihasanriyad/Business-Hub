import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { BarChart3, Boxes, LayoutDashboard, LogOut, Menu, Package, PackagePlus, Receipt, Settings, Share2, ShoppingCart, Truck, Users, X } from 'lucide-react';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { SettingsSync } from '../components/SettingsSync';
import { Logo } from '../components/Logo';
import { useAuth } from '../features/auth/AuthContext';
import { useI18n } from '../i18n/I18nProvider';
import type { TKey } from '../i18n/translations';

// Later phases append entries here (products, inventory, orders, ...).
const NAV: { to: string; key: TKey; icon: typeof LayoutDashboard; end?: boolean; adminOnly?: boolean }[] = [
  { to: '/', key: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/products', key: 'nav.products', icon: Package },
  { to: '/inventory', key: 'nav.inventory', icon: Boxes },
  { to: '/orders', key: 'nav.orders', icon: ShoppingCart },
  { to: '/customers', key: 'nav.customers', icon: Users },
  { to: '/purchases', key: 'nav.purchases', icon: PackagePlus },
  { to: '/suppliers', key: 'nav.suppliers', icon: Truck },
  { to: '/expenses', key: 'nav.expenses', icon: Receipt },
  { to: '/social', key: 'nav.social', icon: Share2 },
  { to: '/reports', key: 'nav.reports', icon: BarChart3, adminOnly: true },
  { to: '/settings', key: 'nav.settings', icon: Settings },
];

function SidebarNav() {
  const { t } = useI18n();
  const { user } = useAuth();
  return (
    <nav aria-label="Main" className="flex-1 space-y-1 px-3">
      {NAV.filter((n) => !n.adminOnly || user?.role === 'admin').map(({ to, key, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              isActive ? 'bg-sky-100 text-sky-900' : 'text-slate-600 hover:bg-sky-50 hover:text-brand-ink'
            }`
          }>
          <Icon className="size-[18px]" aria-hidden />
          {t(key)}
        </NavLink>
      ))}
    </nav>
  );
}

export default function AppLayout() {
  const { t } = useI18n();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!user) return null;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr] print:block">
      <SettingsSync />
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-slate-100 bg-white py-6 lg:flex print:hidden">
        <div className="px-6"><Logo /></div>
        <SidebarNav />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden print:hidden">
          <button type="button" aria-label={t('common.closeMenu')} className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col gap-6 bg-white py-6 shadow-card">
            <div className="flex items-center justify-between px-6">
              <Logo />
              <button type="button" className="btn-ghost !p-2" aria-label={t('common.closeMenu')} onClick={() => setOpen(false)}>
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <SidebarNav />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center print:hidden justify-between gap-3 border-b border-slate-100 bg-white/80 px-4 py-3 backdrop-blur sm:px-6">
          <button type="button" className="btn-ghost !p-2 lg:hidden" aria-label={t('common.openMenu')} aria-expanded={open} onClick={() => setOpen(true)}>
            <Menu className="size-5" aria-hidden />
          </button>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitcher />
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-semibold">{user.name}</p>
              <p className="text-xs text-brand-muted">{t(`role.${user.role}`)}</p>
            </div>
            <button type="button" className="btn-ghost" onClick={() => void logout()}>
              <LogOut className="size-4" aria-hidden />
              <span className="hidden sm:inline">{t('common.logout')}</span>
              <span className="sr-only sm:hidden">{t('common.logout')}</span>
            </button>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8 print:p-0"><Outlet /></main>
      </div>
    </div>
  );
}
