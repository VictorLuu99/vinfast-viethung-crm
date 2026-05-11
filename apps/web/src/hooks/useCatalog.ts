import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Variant {
  id: string;
  modelId: string;
  color: string;
  sku: string;
  priceOverride: number | null;
  sortOrder: number;
  active: boolean;
}

export interface ModelWithVariants {
  id: string;
  name: string;
  sku: string | null;
  basePrice: number | null;
  category: string | null;
  description: string | null;
  active: boolean;
  sortOrder: number;
  variants: Variant[];
}

export interface Accessory {
  id: string;
  sku: string;
  name: string;
  category: string | null;
  basePrice: number;
  description: string | null;
  active: boolean;
  sortOrder: number;
}

export const catalogKeys = {
  modelsWithVariants: ['catalog', 'models', 'with-variants'] as const,
  accessories: (q?: string) => ['catalog', 'accessories', q ?? ''] as const,
};

export function useModelsWithVariants() {
  return useQuery({
    queryKey: catalogKeys.modelsWithVariants,
    queryFn: () => api.get<{ models: ModelWithVariants[] }>('/vehicle-models?include=variants'),
  });
}

export function useAccessories(q?: string) {
  return useQuery({
    queryKey: catalogKeys.accessories(q),
    queryFn: () =>
      api.get<{ accessories: Accessory[] }>(
        `/accessories${q ? `?q=${encodeURIComponent(q)}` : ''}`,
      ),
  });
}

export function useCreateVariant(modelId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      color: string;
      sku: string;
      priceOverride?: number | null;
      sortOrder?: number;
      active?: boolean;
    }) => api.post(`/vehicle-models/${modelId}/variants`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'models'] }),
  });
}

export function useUpdateVariant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      api.patch(`/variants/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'models'] }),
  });
}

export function useDeleteVariant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ result: string }>(`/variants/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'models'] }),
  });
}

export function useCreateAccessory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Omit<Accessory, 'id'>) => api.post('/accessories', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'accessories'] }),
  });
}

export function useUpdateAccessory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Partial<Accessory>) =>
      api.patch(`/accessories/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'accessories'] }),
  });
}

export function useDeleteAccessory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ result: string }>(`/accessories/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'accessories'] }),
  });
}
