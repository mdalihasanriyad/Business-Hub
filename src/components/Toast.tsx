import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';

interface ToastItem {
  id: number;
  kind: 'success' | 'error';
  message: string;
}
interface ToastApi {
  success: (m: string) => void;
  error: (m: string) => void;
}
const ToastContext = createContext<ToastApi | null>(null);
let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((kind: ToastItem['kind'], message: string) => {
    const id = ++seq;
    setItems((l) => [...l, { id, kind, message }]);
    setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), 4500);
  }, []);
  const api = useMemo<ToastApi>(() => ({ success: (m) => push('success', m), error: (m) => push('error', m) }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-end gap-2" role="status" aria-live="polite">
        {items.map((i) => (
          <div key={i.id} className="pointer-events-auto flex max-w-sm items-center gap-2 rounded-xl border border-slate-100 bg-white px-4 py-3 text-sm font-medium shadow-card">
            {i.kind === 'success' ? <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden /> : <XCircle className="size-4 shrink-0 text-red-600" aria-hidden />}
            {i.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
