import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { TrendingUp, TrendingDown, Users, Target, AlertTriangle, Clock } from 'lucide-react';

interface KpiCardProps {
  label: string;
  value: string | number;
  sub?: string;
  color?: string;
  icon: typeof Users;
  iconColor?: string;
}

function KpiCard({ label, value, sub, color, icon: Icon, iconColor }: KpiCardProps) {
  return (
    <Card className="p-3 md:p-4">
      <div className="flex items-start gap-3">
        <div className={cn('rounded-lg p-2 shrink-0', iconColor ?? 'bg-primary/10 text-primary')}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs md:text-sm text-muted-foreground truncate">{label}</div>
          <div className={cn('text-xl md:text-2xl font-bold', color)}>{value}</div>
          {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
        </div>
      </div>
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
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
      <KpiCard label="Tổng lead" value={totals.totalLeads} icon={Users} />
      <KpiCard
        label="Đã chốt"
        value={totals.closed}
        color="text-green-600"
        icon={TrendingUp}
        iconColor="bg-green-100 text-green-600"
      />
      <KpiCard
        label="Tỉ lệ chốt"
        value={`${totals.closeRate}%`}
        icon={Target}
        iconColor="bg-blue-100 text-blue-600"
      />
      <KpiCard
        label="Nóng tồn"
        value={totals.hotUnresolved}
        color="text-red-600"
        icon={TrendingDown}
        iconColor="bg-red-100 text-red-600"
      />
      <KpiCard
        label="Rời 24h"
        value={totals.stale24h}
        color={totals.stale24h > 0 ? 'text-orange-600' : ''}
        icon={totals.stale24h > 0 ? AlertTriangle : Clock}
        iconColor={totals.stale24h > 0 ? 'bg-orange-100 text-orange-600' : 'bg-gray-100 text-gray-600'}
      />
    </div>
  );
}
