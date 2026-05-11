import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired';

export interface Quote {
  id: string;
  code: string;
  leadId: string;
  variantId: string;
  branchId: string;
  status: QuoteStatus;
  basePrice: number;
  totalDiscount: number;
  tradeInValue: number;
  finalPrice: number;
  giftItems: string | null;
  appliedPolicies: string | null;
  notes: string | null;
  validUntil: number;
  createdBy: string;
  createdAt: number;
  sentAt: number | null;
  decidedAt: number | null;
  updatedAt: number;
}

export interface CreateQuoteBody {
  leadId: string;
  variantId: string;
  policyIds: string[];
  tradeInValue?: number;
  notes?: string | null;
  validUntilDays?: number;
}

export interface UpdateQuoteBody {
  policyIds?: string[];
  tradeInValue?: number;
  notes?: string | null;
  validUntilDays?: number;
}

export const quoteKeys = {
  list: (filter: Record<string, string | undefined>) => ['quotes', 'list', filter] as const,
  detail: (id: string) => ['quotes', 'detail', id] as const,
};

function qs(params: Record<string, string | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  return entries.length ? '?' + new URLSearchParams(entries as [string, string][]).toString() : '';
}

export function useQuotes(filter: { leadId?: string; status?: string; branchId?: string } = {}) {
  return useQuery({
    queryKey: quoteKeys.list(filter),
    queryFn: () => api.get<{ quotes: Quote[] }>(`/quotes${qs(filter)}`),
  });
}

export function useQuote(id: string | null) {
  return useQuery({
    queryKey: quoteKeys.detail(id ?? ''),
    enabled: !!id,
    queryFn: () => api.get<{ quote: Quote }>(`/quotes/${id}`),
  });
}

export function useCreateQuote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateQuoteBody) => api.post<{ quote: Quote }>('/quotes', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quotes'] }),
  });
}

export function useUpdateQuote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & UpdateQuoteBody) =>
      api.patch<{ quote: Quote }>(`/quotes/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quotes'] }),
  });
}

export function useTransitionQuote(action: 'send' | 'accept' | 'reject') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<{ quote: Quote }>(`/quotes/${id}/${action}`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quotes'] }),
  });
}

export function useDeleteQuote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/quotes/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quotes'] }),
  });
}
