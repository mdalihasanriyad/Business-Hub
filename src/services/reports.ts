import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { qs } from '../lib/qs';
import type { Dashboard, InventoryReport, ProductSalesReport, ProfitLoss, PurchaseReport, SalesReport } from '../types/reports';

export const useDashboard = () => useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/dashboard'), staleTime: 30_000 });

export const useSalesReport = (p: { from: string; to: string; basis: string; granularity: string }) =>
  useQuery({ queryKey: ['reports', 'sales', p], queryFn: () => api<SalesReport>(`/reports/sales${qs(p)}`), placeholderData: keepPreviousData });

export const useProductSalesReport = (p: { from: string; to: string; basis: string; sort: string }) =>
  useQuery({ queryKey: ['reports', 'products', p], queryFn: () => api<ProductSalesReport>(`/reports/products${qs(p)}`), placeholderData: keepPreviousData });

export const useInventoryReport = (p: { stock: string; sort: string; page: number; pageSize: number }) =>
  useQuery({ queryKey: ['reports', 'inventory', p], queryFn: () => api<InventoryReport>(`/reports/inventory${qs(p)}`), placeholderData: keepPreviousData });

export const usePurchaseReport = (p: { from: string; to: string }) =>
  useQuery({ queryKey: ['reports', 'purchases', p], queryFn: () => api<PurchaseReport>(`/reports/purchases${qs(p)}`), placeholderData: keepPreviousData });

export const useProfitLoss = (p: { from: string; to: string; basis: string }) =>
  useQuery({ queryKey: ['reports', 'pl', p], queryFn: () => api<ProfitLoss>(`/reports/profit-loss${qs(p)}`), placeholderData: keepPreviousData });
