import { Card } from '@/components/ui/card';
import { useSalesPerformance } from '@/hooks/useReports';

export function SaleWorkloadGrid() {
  const { data, isLoading } = useSalesPerformance();
  if (isLoading) return <p className="text-muted-foreground">Dang tai...</p>;
  const sales = data?.sales ?? [];

  return (
    <div>
      <h3 className="mb-3 font-semibold text-sm md:text-base">Workload cac Sale</h3>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {sales.map((s: any) => (
          <Card key={s.saleId} className="p-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold text-sm">
                {s.displayName?.charAt(0)?.toUpperCase() ?? 'S'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-medium text-sm truncate">{s.displayName}</div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>Cham: {s.total - s.purchased - s.lost}</span>
                  <span className="text-green-600 font-medium">Chot: {s.purchased} ({s.closeRate}%)</span>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
