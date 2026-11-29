import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { qs } from '../lib/qs';
import type { Customer, CustomerFilters, Order, OrderFilters, OrderStatus, Payment } from '../types/sales';
import type { Paged } from '../types/catalog';

export const useCustomers = (f: CustomerFilters, enabled = true) =>
  useQuery({ queryKey: ['customers', 'list', f], queryFn: () => api<Paged<Customer>>(`/customers${qs(f)}`), placeholderData: keepPreviousData, enabled });

export const useCustomer = (id: string | undefined) =>
  useQuery({
    queryKey: ['customers', 'detail', id],
    queryFn: () => api<{ customer: Customer; orders: Order[]; orderCount: number; payments: Payment[] }>(`/customers/${id}`),
    enabled: !!id,
  });

export const useDistricts = () =>
  useQuery({ queryKey: ['customers', 'districts'], queryFn: () => api<{ districts: string[] }>('/customers/districts'), staleTime: 60_000 });

export const useOrders = (f: OrderFilters) =>
  useQuery({ queryKey: ['orders', 'list', f], queryFn: () => api<Paged<Order>>(`/orders${qs(f)}`), placeholderData: keepPreviousData });

export const useOrder = (id: string | undefined) =>
  useQuery({
    queryKey: ['orders', 'detail', id],
    queryFn: () =>
      api<{ order: Order; customer: { id: string; name: string; phone: string; email: string | null; district: string } | null; payments: Payment[] }>(`/orders/${id}`),
    enabled: !!id,
  });

/** Orders change stock, customer balances and payments, so everything related is refreshed. */
function useRefresh() {
  const qc = useQueryClient();
  return () =>
    Promise.all(['customers', 'orders', 'products', 'inventory'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useSaveCustomer() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) =>
      id ? api<{ customer: Customer }>(`/customers/${id}`, { method: 'PUT', body }) : api<{ customer: Customer }>('/customers', { method: 'POST', body }),
    onSuccess: refresh,
  });
}

export function useArchiveCustomer() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => api<{ ok: boolean }>(`/customers/${id}`, { method: 'DELETE' }), onSuccess: refresh });
}

export function useSaveOrder() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) =>
      id ? api<{ order: Order }>(`/orders/${id}`, { method: 'PUT', body }) : api<{ order: Order }>('/orders', { method: 'POST', body }),
    onSuccess: refresh,
  });
}

export function useOrderStatus() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: OrderStatus; note?: string }) =>
      api<{ order: Order }>(`/orders/${id}/status`, { method: 'POST', body: { status, note } }),
    onSuccess: refresh,
  });
}

export function useRecordPayment() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ customerId, orderId, body }: { customerId: string; orderId?: string; body: unknown }) =>
      api<{ payment: Payment }>(orderId ? `/orders/${orderId}/payments` : `/customers/${customerId}/payments`, { method: 'POST', body }),
    onSuccess: refresh,
  });
}
