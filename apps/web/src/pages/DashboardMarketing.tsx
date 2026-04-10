import { useDashboard } from '@/hooks/useReports';
import { KpiCards } from '@/components/dashboard/KpiCards';
import { HotspotAlerts } from '@/components/dashboard/HotspotAlerts';
import { SaleWorkloadGrid } from '@/components/dashboard/SaleWorkloadGrid';
import { CreateLeadDialog } from '@/components/leads/CreateLeadDialog';

export function DashboardMarketing() {
  const { data, isLoading } = useDashboard();
  if (isLoading) return <p className="text-muted-foreground">Đang tải dashboard...</p>;
  if (!data) return null;

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg md:text-2xl font-bold">Tổng quan Marketing</h1>
        <CreateLeadDialog />
      </div>
      <KpiCards totals={data.totals} />
      <HotspotAlerts followUp={data.followUp} />
      <SaleWorkloadGrid />
    </div>
  );
}
