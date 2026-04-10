import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface VehicleModel {
  id: string;
  name: string;
  category: string | null;
  basePrice: number | null;
  active: boolean;
  sortOrder: number;
}

export function useVehicleModels() {
  return useQuery({
    queryKey: ['vehicle-models'],
    queryFn: async () => {
      const body = await api.get<{ models: VehicleModel[] }>('/vehicle-models');
      return body.models;
    },
    staleTime: 60 * 60 * 1000,
  });
}
