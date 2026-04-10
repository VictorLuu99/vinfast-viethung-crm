import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface LeadSource {
  id: string;
  name: string;
  icon: string | null;
  sortOrder: number;
  active: boolean;
}

export function useLeadSources() {
  return useQuery({
    queryKey: ['lead-sources'],
    queryFn: async () => {
      const body = await api.get<{ sources: LeadSource[] }>('/lead-sources');
      return body.sources;
    },
    staleTime: 60 * 60 * 1000, // 1h cache
  });
}
