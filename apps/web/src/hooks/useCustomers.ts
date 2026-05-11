import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type CustomerSegment = 'normal' | 'vip';

export interface Customer {
  id: string;
  phone: string;
  fullName: string | null;
  area: string | null;
  notes: string | null;
  firstSeenAt: number;
  lastSeenAt: number;
  totalLeads: number;
  hasPurchased: boolean;
  dob: number | null;
  address: string | null;
  email: string | null;
  segment: CustomerSegment;
  createdAt: number;
  updatedAt: number;
}

export interface CustomerDocument {
  id: string;
  customerId: string;
  type: 'cmnd' | 'contract' | 'other';
  url: string;
  note: string | null;
  createdBy: string;
  createdAt: number;
}

export interface CustomerMaintenance {
  id: string;
  customerId: string;
  scheduledAt: number;
  km: number | null;
  notes: string | null;
  completedAt: number | null;
  completedBy: string | null;
  taskGeneratedAt: number | null;
  createdBy: string;
  createdAt: number;
}

export interface CustomerDetail {
  customer: Customer;
  leads: any[];
  orders: any[];
  documents: CustomerDocument[];
  maintenance: CustomerMaintenance[];
}

export interface UpdateCustomerBody {
  fullName?: string;
  area?: string | null;
  dob?: number | null;
  address?: string | null;
  email?: string | null;
  segment?: CustomerSegment;
  notes?: string | null;
}

export interface CreateDocumentBody {
  type: 'cmnd' | 'contract' | 'other';
  url: string;
  note?: string | null;
}

export interface CreateMaintenanceBody {
  scheduledAt: number;
  km?: number | null;
  notes?: string | null;
}

export interface UpdateMaintenanceBody {
  scheduledAt?: number;
  km?: number | null;
  notes?: string | null;
}

export const customerKeys = {
  list: (filter: Record<string, string | undefined>) => ['customers', 'list', filter] as const,
  detail: (id: string) => ['customers', 'detail', id] as const,
};

function qs(params: Record<string, string | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  return entries.length ? '?' + new URLSearchParams(entries as [string, string][]).toString() : '';
}

export function useCustomers(filter: {
  q?: string;
  segment?: string;
  hasPurchased?: string;
  branchId?: string;
} = {}) {
  return useQuery({
    queryKey: customerKeys.list(filter),
    queryFn: () => api.get<{ customers: Customer[] }>(`/customers${qs(filter)}`),
  });
}

export function useCustomerDetail(id: string) {
  return useQuery({
    queryKey: customerKeys.detail(id),
    queryFn: () => api.get<CustomerDetail>(`/customers/${id}`),
    enabled: !!id,
  });
}

export function useUpdateCustomer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateCustomerBody }) =>
      api.patch<{ customer: Customer }>(`/customers/${id}`, body),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: customerKeys.detail(id) });
      qc.invalidateQueries({ queryKey: ['customers', 'list'] });
    },
  });
}

export function useCreateDocument(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateDocumentBody) =>
      api.post<{ document: CustomerDocument }>(`/customers/${customerId}/documents`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: customerKeys.detail(customerId) });
    },
  });
}

export function useDeleteDocument(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (docId: string) =>
      api.delete<{ ok: boolean }>(`/customers/${customerId}/documents/${docId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: customerKeys.detail(customerId) });
    },
  });
}

export function useCreateMaintenance(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateMaintenanceBody) =>
      api.post<{ maintenance: CustomerMaintenance }>(`/customers/${customerId}/maintenance`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: customerKeys.detail(customerId) });
    },
  });
}

export function useUpdateMaintenance(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ mId, body }: { mId: string; body: UpdateMaintenanceBody }) =>
      api.patch<{ maintenance: CustomerMaintenance }>(
        `/customers/${customerId}/maintenance/${mId}`,
        body,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: customerKeys.detail(customerId) });
    },
  });
}

export function useCompleteMaintenance(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (mId: string) =>
      api.post<{ maintenance: CustomerMaintenance }>(
        `/customers/${customerId}/maintenance/${mId}/complete`,
        {},
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: customerKeys.detail(customerId) });
    },
  });
}

export function useDeleteMaintenance(customerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (mId: string) =>
      api.delete<{ ok: boolean }>(`/customers/${customerId}/maintenance/${mId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: customerKeys.detail(customerId) });
    },
  });
}
