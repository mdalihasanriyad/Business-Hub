import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { qs } from '../lib/qs';
import type { Paged } from '../types/catalog';
import type {
  Expense,
  ExpenseCategory,
  ExpenseFilters,
  ExpenseSummary,
  Purchase,
  PurchaseFilters,
  PurchaseStatus,
  Supplier,
  SupplierFilters,
  SupplierPayment,
} from '../types/purchasing';

export const useSuppliers = (f: SupplierFilters, enabled = true) =>
  useQuery({ queryKey: ['suppliers', 'list', f], queryFn: () => api<Paged<Supplier>>(`/suppliers${qs(f)}`), placeholderData: keepPreviousData, enabled });

export const useSupplier = (id: string | undefined) =>
  useQuery({
    queryKey: ['suppliers', 'detail', id],
    queryFn: () => api<{ supplier: Supplier; purchases: Purchase[]; purchaseCount: number; payments: SupplierPayment[] }>(`/suppliers/${id}`),
    enabled: !!id,
  });

export const usePurchases = (f: PurchaseFilters) =>
  useQuery({ queryKey: ['purchases', 'list', f], queryFn: () => api<Paged<Purchase>>(`/purchases${qs(f)}`), placeholderData: keepPreviousData });

export const usePurchase = (id: string | undefined) =>
  useQuery({
    queryKey: ['purchases', 'detail', id],
    queryFn: () =>
      api<{
        purchase: Purchase;
        supplier: { id: string; name: string; phone: string; email: string | null; address: string; contactPerson: string } | null;
        payments: SupplierPayment[];
      }>(`/purchases/${id}`),
    enabled: !!id,
  });

export const useExpenseCategories = (all = false) =>
  useQuery({
    queryKey: ['expenses', 'categories', all],
    queryFn: () => api<{ items: ExpenseCategory[] }>(`/expense-categories${qs({ all: all ? 1 : undefined })}`),
    staleTime: 30_000,
  });

export const useExpenses = (f: ExpenseFilters) =>
  useQuery({
    queryKey: ['expenses', 'list', f],
    queryFn: () => api<Paged<Expense> & { totalAmount: number }>(`/expenses${qs(f)}`),
    placeholderData: keepPreviousData,
  });

export const useExpenseSummary = (from: string, to: string) =>
  useQuery({ queryKey: ['expenses', 'summary', from, to], queryFn: () => api<ExpenseSummary>(`/expenses/summary${qs({ from, to })}`) });

/** Purchases move stock, supplier balances and payments, so everything related is refreshed. */
function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all(['suppliers', 'purchases', 'products', 'inventory', 'expenses'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useSaveSupplier() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) =>
      id ? api<{ supplier: Supplier }>(`/suppliers/${id}`, { method: 'PUT', body }) : api<{ supplier: Supplier }>('/suppliers', { method: 'POST', body }),
    onSuccess: refresh,
  });
}
export function useArchiveSupplier() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => api<{ ok: boolean }>(`/suppliers/${id}`, { method: 'DELETE' }), onSuccess: refresh });
}
export function useSavePurchase() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) =>
      id ? api<{ purchase: Purchase }>(`/purchases/${id}`, { method: 'PUT', body }) : api<{ purchase: Purchase }>('/purchases', { method: 'POST', body }),
    onSuccess: refresh,
  });
}
export function usePurchaseStatus() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: PurchaseStatus; note?: string }) =>
      api<{ purchase: Purchase }>(`/purchases/${id}/status`, { method: 'POST', body: { status, note } }),
    onSuccess: refresh,
  });
}
export function useRecordSupplierPayment() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ supplierId, purchaseId, body }: { supplierId: string; purchaseId?: string; body: unknown }) =>
      api<{ payment: SupplierPayment }>(purchaseId ? `/purchases/${purchaseId}/payments` : `/suppliers/${supplierId}/payments`, { method: 'POST', body }),
    onSuccess: refresh,
  });
}
export function useSaveCategory() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) =>
      id ? api<{ category: ExpenseCategory }>(`/expense-categories/${id}`, { method: 'PUT', body }) : api<{ category: ExpenseCategory }>('/expense-categories', { method: 'POST', body }),
    onSuccess: refresh,
  });
}
export function useSaveExpense() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) =>
      id ? api<{ expense: Expense }>(`/expenses/${id}`, { method: 'PUT', body }) : api<{ expense: Expense }>('/expenses', { method: 'POST', body }),
    onSuccess: refresh,
  });
}
export function useVoidExpense() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, restore }: { id: string; restore?: boolean }) =>
      restore ? api<{ ok: boolean }>(`/expenses/${id}/restore`, { method: 'POST' }) : api<{ ok: boolean }>(`/expenses/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
}
