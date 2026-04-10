import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface KpiCardProps {
  label: string;
  value: string | number;
  sub?: string;
  color?: string;
}

function KpiCard({ label, value, sub, color }: KpiCardProps) {
  return (
    <Card className="p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={cn('text-2xl font-bold', color)}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </Card>
  );
}

interface Props {
  totals: {
    totalLeads: number;
    closed: number;
    closeRate: number;
    hotUnresolved: number;
    stale24h: number;
    uncontacted: number;
  };
}

export function KpiCards({ totals }: Props) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
      <KpiCard label="Tổng lead" value={totals.totalLeads} />
      <KpiCard label="Đã chốt" value={totals.closed} color="text-green-600" />
      <KpiCard label="Tỉ lệ chốt" value={`${totals.closeRate}%`} />
      <KpiCard label="🔴 Nóng tồn" value={totals.hotUnresolved} color="text-red-600" />
      <KpiCard label="⏰ Rơi 24h" value={totals.stale24h} color={totals.stale24h > 0 ? 'text-orange-600' : ''} />
    </div>
  );
}
