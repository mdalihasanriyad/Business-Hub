import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useDebounced } from '../../hooks/useDebounced';
import { useI18n } from '../../i18n/I18nProvider';
import { useSuppliers } from '../../services/purchasing';
import type { Supplier } from '../../types/purchasing';
import { SupplierFormModal } from './SupplierFormModal';

export function SupplierPicker({ onPick }: { onPick: (s: Supplier) => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const dq = useDebounced(q.trim(), 250);
  const res = useSuppliers({ q: dq, status: 'active', sort: 'name', dir: 'asc', page: 1, pageSize: 6 }, dq.length > 0);
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('purchases.searchSupplier')} aria-label={t('purchases.f.supplier')} />
        </div>
        <button type="button" className="btn-ghost border border-slate-200" onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden />
          {t('suppliers.add')}
        </button>
      </div>
      {dq && res.data && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-white">
          {res.data.items.length === 0 && <li className="px-3 py-3 text-sm text-brand-muted">{t('common.noResults')}</li>}
          {res.data.items.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onPick(s)} className="flex w-full items-center px-3 py-2 text-left hover:bg-sky-50">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{s.name}</span>
                  <span className="block text-xs text-brand-muted">{s.phone}{s.contactPerson && ` · ${s.contactPerson}`}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {creating && <SupplierFormModal onClose={() => setCreating(false)} onSaved={onPick} />}
    </div>
  );
}
