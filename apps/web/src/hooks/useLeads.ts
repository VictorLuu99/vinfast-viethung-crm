import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface LeadListItem {
  lead: {
    id: string;
    status: string;
    priority: string;
    assignedSaleId: string | null;
    assignedMktId: string | null;
    shift: 'day' | 'night';
    branchId: string | null;
    receivedAt: number;
    lastStatusAt: number;
    createdAt: number;
    updatedAt: number;
    saleNote: string | null;
    adminNote: string | null;
  };
  customer: {
    id: string;
    phone: string;
    fullName: string | null;
    area: string | null;
  };
}

export interface LeadsListResponse {
  leads: LeadListItem[];
  pagination: { page: number; pageSize: number; total: number };
}

export function useLeadsList(filters: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== '') params.set(k, String(v));
  }
  return useQuery({
    queryKey: ['leads', Object.fromEntries(params)],
    queryFn: () => api.get<LeadsListResponse>(`/leads?${params.toString()}`),
  });
}

export const LEADS_PAGE_SIZE = 50;

function buildLeadsParams(filters: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== '') params.set(k, String(v));
  }
  return params;
}

export function useLeadsInfinite(filters: Record<string, string | number | undefined>) {
  const params = buildLeadsParams(filters);
  return useInfiniteQuery({
    queryKey: ['leads', 'infinite', Object.fromEntries(params)],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      params.set('page', String(pageParam));
      params.set('pageSize', String(LEADS_PAGE_SIZE));
      return api.get<LeadsListResponse>(`/leads?${params.toString()}`);
    },
    getNextPageParam: (lastPage) => {
      const { page, pageSize, total } = lastPage.pagination;
      return page * pageSize < total ? page + 1 : undefined;
    },
  });
}

/** Fetch every page of the current filter set (API caps pageSize at 100) — used for full Excel export. */
export async function fetchAllLeads(filters: Record<string, string | number | undefined>) {
  const all: LeadListItem[] = [];
  const pageSize = 100;
  for (let page = 1; ; page++) {
    const params = buildLeadsParams(filters);
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));
    const res = await api.get<LeadsListResponse>(`/leads?${params.toString()}`);
    all.push(...res.leads);
    if (res.leads.length < pageSize || all.length >= res.pagination.total) break;
  }
  return all;
}

export function useLeadDetail(id: string | null) {
  return useQuery({
    enabled: !!id,
    queryKey: ['leads', 'detail', id],
    queryFn: () => api.get<any>(`/leads/${id}`),
  });
}

export function useCreateLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: any) => api.post<{ lead: any; duplicateWarning: any }>('/leads', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export function useAcceptLead(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>(`/leads/${id}/accept`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export function useChangeStatus(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { status: string; note?: string | null }) =>
      api.post<{ ok: true }>(`/leads/${id}/status`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export function useAssignLead(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (saleId: string) => api.post<{ ok: true }>(`/leads/${id}/assign`, { saleId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export function useClosePurchase(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      vehicleModelId: string;
      color: string;
      salePrice: number;
      paymentMethod: 'cash' | 'installment';
      invoiceNumber?: string | null;
    }) => api.post<{ lead: any }>(`/leads/${id}/close-purchase`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export interface UpdateLeadInfoInput {
  fullName?: string;
  area?: string | null;
  sourceId?: string;
  vehicleModelIds?: string[];
  priority?: 'hot' | 'warm' | 'cold';
  adminNote?: string | null;
  saleNote?: string | null;
  assignedMktId?: string | null;
  shift?: 'day' | 'night';
  assignedSaleId?: string;
}

export function useUpdateLead(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateLeadInfoInput) => api.patch<{ ok: true }>(`/leads/${id}`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['leads', 'detail', id] });
    },
  });
}

export function useAddNote(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { content: string; type: 'sale' | 'admin' }) =>
      api.post<{ ok: true }>(`/leads/${id}/note`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}
