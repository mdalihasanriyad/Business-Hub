import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth, type Role } from '../features/auth/AuthContext';
import { useI18n } from '../i18n/I18nProvider';
import { safeRedirect } from '../lib/redirect';
import { FullPageSpinner } from './Spinner';
import { ForbiddenPage } from '../pages/StatusPages';

export function ProtectedRoute({ roles }: { roles?: Role[] }) {
  const { user, isLoading, isError, refetch } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (isLoading) return <FullPageSpinner />;
  if (isError) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="space-y-4">
          <p className="text-sm text-brand-muted">{t('session.error')}</p>
          <button type="button" className="btn-primary" onClick={refetch}>
            {t('common.retry')}
          </button>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <ForbiddenPage />;
  return <Outlet />;
}

/** Login/setup pages: signed-in users are sent on to where they were headed (or the dashboard). */
export function GuestRoute() {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <FullPageSpinner />;
  if (user) return <Navigate to={safeRedirect(location.state)} replace />;
  return <Outlet />;
}
