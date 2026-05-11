import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

interface DateParams {
  branchId?: string;
  dateFrom?: number;
  dateTo?: number;
}

export function useDashboard(params?: DateParams) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  if (params?.dateFrom) qp.set('dateFrom', String(params.dateFrom));
  if (params?.dateTo) qp.set('dateTo', String(params.dateTo));
  return useQuery({
    queryKey: ['reports', 'dashboard', params?.branchId ?? 'all', params?.dateFrom, params?.dateTo],
    queryFn: () => api.get<any>(`/reports/dashboard?${qp.toString()}`),
    staleTime: 5 * 60 * 1000,
  });
}

export function useSalesPerformance(params?: DateParams) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  if (params?.dateFrom) qp.set('dateFrom', String(params.dateFrom));
  if (params?.dateTo) qp.set('dateTo', String(params.dateTo));
  return useQuery({
    queryKey: ['reports', 'sales-performance', params?.branchId ?? 'all', params?.dateFrom, params?.dateTo],
    queryFn: () => api.get<{ sales: any[] }>(`/reports/sales-performance?${qp.toString()}`),
    staleTime: 5 * 60 * 1000,
  });
}

export function useMarketingPerformance(params?: DateParams) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  if (params?.dateFrom) qp.set('dateFrom', String(params.dateFrom));
  if (params?.dateTo) qp.set('dateTo', String(params.dateTo));
  return useQuery({
    queryKey: ['reports', 'marketing-performance', params?.branchId ?? 'all', params?.dateFrom, params?.dateTo],
    queryFn: () => api.get<{ data: Array<{ userId: string; displayName: string; totalLeads: number }> }>('/reports/marketing-performance?' + qp.toString()),
    staleTime: 5 * 60 * 1000,
  });
}

export function useLeaderboard() {
  return useQuery({
    queryKey: ['reports', 'leaderboard'],
    queryFn: () => api.get<{ sales: any[] }>('/reports/leaderboard'),
    staleTime: 5 * 60 * 1000,
  });
}

export function useFollowUpNeeded() {
  return useQuery({
    queryKey: ['reports', 'follow-up-needed'],
    queryFn: () => api.get<{
      uncontacted: number;
      stale24h: number;
      hot3d: number;
      considering7d: number;
      new14d: number;
    }>('/reports/follow-up-needed'),
    staleTime: 60 * 1000,
  });
}

/* ---------------------------------------------------------------
 * Extended reports (D2)
 * --------------------------------------------------------------- */

export interface RevenueFilters {
  dateFrom?: number;
  dateTo?: number;
  branchId?: string;
  saleId?: string;
  groupBy?: 'sale' | 'branch' | 'model' | 'day';
}

export interface RevenueRow {
  key: string;
  keyName: string;
  ordersCount: number;
  revenue: number;
}

export interface RevenueReportData {
  rows: RevenueRow[];
  totalOrders: number;
  totalRevenue: number;
}

export function useRevenueReport(filters: RevenueFilters) {
  const qp = new URLSearchParams();
  if (filters.dateFrom) qp.set('dateFrom', String(filters.dateFrom));
  if (filters.dateTo) qp.set('dateTo', String(filters.dateTo));
  if (filters.branchId) qp.set('branchId', filters.branchId);
  if (filters.saleId) qp.set('saleId', filters.saleId);
  if (filters.groupBy) qp.set('groupBy', filters.groupBy);
  return useQuery({
    queryKey: ['reports', 'revenue', filters],
    queryFn: () => api.get<RevenueReportData>(`/reports/revenue?${qp.toString()}`),
    staleTime: 2 * 60 * 1000,
  });
}

export interface InventoryFilters {
  dateFrom?: number;
  dateTo?: number;
  branchId?: string;
  itemType?: string;
}

export interface InventoryCurrentRow {
  itemType: string;
  itemId: string;
  name: string;
  branchId: string;
  quantity: number;
}

export interface InventoryTurnoverRow {
  itemType: string;
  itemId: string;
  name: string;
  branchId: string;
  soldQty: number;
}

export interface InventoryTurnoverData {
  current: InventoryCurrentRow[];
  turnover: InventoryTurnoverRow[];
}

export function useInventoryTurnover(filters: InventoryFilters) {
  const qp = new URLSearchParams();
  if (filters.dateFrom) qp.set('dateFrom', String(filters.dateFrom));
  if (filters.dateTo) qp.set('dateTo', String(filters.dateTo));
  if (filters.branchId) qp.set('branchId', filters.branchId);
  if (filters.itemType) qp.set('itemType', filters.itemType);
  return useQuery({
    queryKey: ['reports', 'inventory-turnover', filters],
    queryFn: () => api.get<InventoryTurnoverData>(`/reports/inventory-turnover?${qp.toString()}`),
    staleTime: 2 * 60 * 1000,
  });
}

export interface SalePerformanceFilters {
  dateFrom?: number;
  dateTo?: number;
  branchId?: string;
  saleId?: string;
}

export interface SalePerformanceRow {
  saleId: string;
  displayName: string;
  branchId: string | null;
  leadsAssigned: number;
  quotesCreated: number;
  ordersCreated: number;
  ordersDelivered: number;
  conversionL2Q: number;
  conversionQ2O: number;
  revenue: number;
}

export interface SalePerformanceData {
  rows: SalePerformanceRow[];
}

export function useSalePerformance(filters: SalePerformanceFilters) {
  const qp = new URLSearchParams();
  if (filters.dateFrom) qp.set('dateFrom', String(filters.dateFrom));
  if (filters.dateTo) qp.set('dateTo', String(filters.dateTo));
  if (filters.branchId) qp.set('branchId', filters.branchId);
  if (filters.saleId) qp.set('saleId', filters.saleId);
  return useQuery({
    queryKey: ['reports', 'sale-performance', filters],
    queryFn: () => api.get<SalePerformanceData>(`/reports/sale-performance?${qp.toString()}`),
    staleTime: 2 * 60 * 1000,
  });
}

export interface TradeInFilters {
  dateFrom?: number;
  dateTo?: number;
  branchId?: string;
}

export interface TradeInRow {
  orderId: string;
  code: string;
  customerName: string | null;
  customerPhone: string;
  variantSku: string;
  modelName: string;
  tradeInValue: number;
  finalPrice: number;
  branchName: string;
  saleName: string;
  deliveredAt: number | null;
}

export interface TradeInReportData {
  rows: TradeInRow[];
  totalCount: number;
  totalTradeIn: number;
}

export function useTradeInReport(filters: TradeInFilters) {
  const qp = new URLSearchParams();
  if (filters.dateFrom) qp.set('dateFrom', String(filters.dateFrom));
  if (filters.dateTo) qp.set('dateTo', String(filters.dateTo));
  if (filters.branchId) qp.set('branchId', filters.branchId);
  return useQuery({
    queryKey: ['reports', 'trade-in', filters],
    queryFn: () => api.get<TradeInReportData>(`/reports/trade-in?${qp.toString()}`),
    staleTime: 2 * 60 * 1000,
  });
}
