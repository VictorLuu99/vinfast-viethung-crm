import { Card } from '@/components/ui/card';
import { useSalesPerformance } from '@/hooks/useReports';

export function SaleWorkloadGrid() {
  const { data, isLoading } = useSalesPerformance();
  if (isLoading) return <p>Đang tải…</p>;
  const sales = data?.sales ?? [];

  return (
    <div>
      <h3 className="mb-2 font-semibold">Workload các Sale</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {sales.map((s: any) => (
          <Card key={s.saleId} className="p-3 text-sm">
            <div className="font-medium">{s.displayName}</div>
            <div className="text-muted-foreground">Đang chăm: {s.total - s.purchased - s.lost}</div>
            <div className="text-muted-foreground">Chốt: {s.purchased} ({s.closeRate}%)</div>
            <div className="text-xs mt-1">{s.rank}</div>
          </Card>
        ))}
      </div>
    </div>
  );
}
