import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface SaleWithLoad {
  id: string;
  displayName: string;
  branchId: string | null;
  activeLeadCount: number;
}

export function useSalesWithLoad() {
  return useQuery({
    queryKey: ['users', 'sales-with-load'],
    queryFn: () => api.get<{ sales: SaleWithLoad[] }>('/users/sales-with-load'),
    staleTime: 30_000,
  });
}

export interface MarketingUser {
  id: string;
  displayName: string;
  branchId: string | null;
}

/** Active marketing users — for the "MKT phụ trách" selector. */
export function useMarketingUsers() {
  return useQuery({
    queryKey: ['users', 'marketing'],
    queryFn: () => api.get<{ users: MarketingUser[] }>('/users?role=marketing&active=true'),
    staleTime: 60_000,
  });
}
