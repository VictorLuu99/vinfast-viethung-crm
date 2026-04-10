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
