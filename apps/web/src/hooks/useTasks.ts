import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type TaskType = 'call' | 'test_drive' | 'delivery' | 'follow_up' | 'other';
export type TaskStatus = 'pending' | 'done' | 'overdue' | 'cancelled';
export type TaskListFilter = 'today' | 'overdue' | 'upcoming' | 'all';

export interface Task {
  id: string;
  type: TaskType;
  title: string;
  description: string | null;
  status: TaskStatus;
  dueAt: number;
  assignedTo: string;
  relatedLeadId: string | null;
  relatedOrderId: string | null;
  relatedCustomerId: string | null;
  branchId: string | null;
  notifiedAt: number | null;
  doneAt: number | null;
  cancelledAt: number | null;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface CreateTaskBody {
  type: TaskType;
  title: string;
  description?: string | null;
  dueAt: number;
  assignedTo?: string;
  relatedLeadId?: string | null;
  relatedOrderId?: string | null;
  relatedCustomerId?: string | null;
}

export interface UpdateTaskBody {
  type?: TaskType;
  title?: string;
  description?: string | null;
  dueAt?: number;
  relatedLeadId?: string | null;
  relatedOrderId?: string | null;
  relatedCustomerId?: string | null;
}

export const taskKeys = {
  list: (filter: Record<string, string | undefined>) => ['tasks', 'list', filter] as const,
  detail: (id: string) => ['tasks', 'detail', id] as const,
};

function qs(params: Record<string, string | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  return entries.length ? '?' + new URLSearchParams(entries as [string, string][]).toString() : '';
}

export function useTasks(
  filter: {
    filter?: TaskListFilter;
    assignedTo?: string;
    status?: string;
    type?: string;
    branchId?: string;
    relatedLeadId?: string;
    relatedOrderId?: string;
  } = {},
) {
  return useQuery({
    queryKey: taskKeys.list(filter as Record<string, string | undefined>),
    queryFn: () => api.get<{ tasks: Task[] }>(`/tasks${qs(filter as Record<string, string | undefined>)}`),
  });
}

export function useTask(id: string | null) {
  return useQuery({
    queryKey: taskKeys.detail(id ?? ''),
    enabled: !!id,
    queryFn: () => api.get<{ task: Task }>(`/tasks/${id}`),
  });
}

export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateTaskBody) => api.post<{ task: Task }>('/tasks', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}

export function useUpdateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & UpdateTaskBody) =>
      api.patch<{ task: Task }>(`/tasks/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}

export function useCompleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<{ task: Task }>(`/tasks/${id}/done`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}

export function useCancelTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<{ task: Task }>(`/tasks/${id}/cancel`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete<{ ok: boolean }>(`/tasks/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}
