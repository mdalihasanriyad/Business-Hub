import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function StatCard({ icon: Icon, label, value, hint, tone, to }: { icon: LucideIcon; label: string; value: ReactNode; hint?: ReactNode; tone: string; to?: string }) {
  const body = (
    <>
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="size-5" aria-hidden /></span>
      <div className="min-w-0">
        <p className="text-xs text-brand-muted">{label}</p>
        <p className="truncate text-lg font-bold">{value}</p>
        {hint && <p className="truncate text-xs text-brand-muted">{hint}</p>}
      </div>
    </>
  );
  const cls = 'card flex items-center gap-4 p-4';
  return to ? <Link to={to} className={`${cls} transition hover:border-sky-200 hover:shadow-soft`}>{body}</Link> : <div className={cls}>{body}</div>;
}
