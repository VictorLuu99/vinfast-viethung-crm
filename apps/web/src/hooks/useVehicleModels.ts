import { useQuery } from '@tanstack/react-query';

const SEED_VEHICLES = [
  { id: 'feliz-s', name: 'Feliz S' },
  { id: 'feliz-2025', name: 'Feliz 2025' },
  { id: 'evo-lite', name: 'Evo Lite' },
  { id: 'evo-grand', name: 'Evo Grand' },
  { id: 'evo-max', name: 'Evo Max' },
  { id: 'klara-s', name: 'Klara S' },
  { id: 'klara-a2', name: 'Klara A2' },
  { id: 'vento-neo', name: 'Vento Neo' },
  { id: 'theon-s', name: 'Theon S' },
  { id: 'tempest', name: 'Tempest' },
];

export function useVehicleModels() {
  return useQuery({
    queryKey: ['vehicle-models'],
    queryFn: async () => SEED_VEHICLES,
    staleTime: Infinity,
  });
}
