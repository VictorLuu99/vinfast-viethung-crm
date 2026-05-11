import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface WorkspaceTodayTasks {
  total: number;
  done: number;
  overdue: number;
  pending: number;
}

export interface WorkspaceActiveLeads {
  total: number;
  uncontacted: number;
  warm: number;
  hot: number;
}

export interface WorkspaceProcessingOrders {
  draft: number;
  deposited: number;
}

export interface WorkspaceMonthlyKpi {
  ordersDelivered: number;
  revenue: number;
}

export interface WorkspaceLowStockItem {
  itemType: string;
  itemId: string;
  name: string | null;
  quantity: number;
  branchId: string;
}

export interface WorkspaceSummary {
  todayTasks: WorkspaceTodayTasks;
  activeLeads: WorkspaceActiveLeads;
  pendingQuotes: number;
  processingOrders: WorkspaceProcessingOrders;
  monthlyKpi: WorkspaceMonthlyKpi;
  lowStock?: WorkspaceLowStockItem[];
}

export const workspaceSummaryKey = ['workspace', 'summary'] as const;

export function useWorkspaceSummary() {
  return useQuery({
    queryKey: workspaceSummaryKey,
    queryFn: () => api.get<WorkspaceSummary>('/reports/workspace-summary'),
    staleTime: 60 * 1000, // 60 seconds
  });
}
