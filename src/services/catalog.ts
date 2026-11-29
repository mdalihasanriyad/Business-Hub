import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { qs } from '../lib/qs';
import type { BatchWithProduct, InvTx, Paged, Product, ProductFilters, StockKind, Batch } from '../types/catalog';

export const useProducts = (f: ProductFilters, enabled = true) =>
  useQuery({
    queryKey: ['products', 'list', f],
    queryFn: () => api<Paged<Product>>(`/products${qs(f)}`),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useProductFacets = () =>
  useQuery({
    queryKey: ['products', 'facets'],
    queryFn: () => api<{ categories: string[]; brands: string[] }>('/products/facets'),
    staleTime: 60_000,
  });

export const useProduct = (id: string | undefined) =>
  useQuery({
    queryKey: ['products', 'detail', id],
    queryFn: () => api<{ product: Product; batches: Batch[]; transactions: InvTx[] }>(`/products/${id}`),
    enabled: !!id,
  });

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: ['products'] }), qc.invalidateQueries({ queryKey: ['inventory'] })]);
}

export function useSaveProduct() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) =>
      id ? api<{ product: Product }>(`/products/${id}`, { method: 'PUT', body }) : api<{ product: Product }>('/products', { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useArchiveProduct() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: boolean }>(`/products/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export const uploadProductImage = (data: string) => api<{ imageId: string }>('/files/product-image', { method: 'POST', body: { data } });

export function useStockMutation(kind: StockKind) {
  const invalidate = useInvalidate();
  const path = kind === 'in' ? 'stock-in' : kind === 'out' ? 'stock-out' : 'adjust';
  return useMutation({
    mutationFn: (body: unknown) => api<{ transaction: InvTx }>(`/inventory/${path}`, { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export const useInventorySummary = (days = 30) =>
  useQuery({
    queryKey: ['inventory', 'summary', days],
    queryFn: () => api<{ days: number; products: number; stockValue: number; lowStock: number; expiring: number; expired: number }>(`/inventory/summary${qs({ days })}`),
  });

export const useInventoryAlerts = (days = 30) =>
  useQuery({
    queryKey: ['inventory', 'alerts', days],
    queryFn: () => api<{ days: number; lowStock: Product[]; expiring: BatchWithProduct[]; expired: BatchWithProduct[] }>(`/inventory/alerts${qs({ days })}`),
  });

export const useTransactions = (p: { type?: string; from?: string; to?: string; productId?: string; page: number; pageSize: number }) =>
  useQuery({
    queryKey: ['inventory', 'tx', p],
    queryFn: () => api<Paged<InvTx>>(`/inventory/transactions${qs(p)}`),
    placeholderData: keepPreviousData,
  });

export const useBatches = (p: { state?: string; days?: number; page: number; pageSize: number }) =>
  useQuery({
    queryKey: ['inventory', 'batches', p],
    queryFn: () => api<Paged<BatchWithProduct>>(`/inventory/batches${qs(p)}`),
    placeholderData: keepPreviousData,
  });
