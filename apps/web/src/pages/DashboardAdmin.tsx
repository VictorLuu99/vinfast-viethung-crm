import { useAuth } from '@/hooks/useAuth';
import { useDashboard } from '@/hooks/useReports';
import { KpiCards } from '@/components/dashboard/KpiCards';
import { StatusPipeline } from '@/components/dashboard/StatusPipeline';
import { HotspotAlerts } from '@/components/dashboard/HotspotAlerts';
import { SaleWorkloadGrid } from '@/components/dashboard/SaleWorkloadGrid';

export function DashboardAdmin() {
  const { user } = useAuth();
  const { data, isLoading } = useDashboard({ branchId: user?.branchId ?? undefined });
  if (isLoading) return <p className="text-muted-foreground">Đang tải dashboard...</p>;
  if (!data) return null;

  return (
    <div className="space-y-4 md:space-y-6">
      <h1 className="text-lg md:text-2xl font-bold">Tổng quan {user?.branchId?.toUpperCase()}</h1>
      <KpiCards totals={data.totals} />
      <StatusPipeline data={data.statusDistribution} />
      <HotspotAlerts followUp={data.followUp} />
      <SaleWorkloadGrid />
    </div>
  );
}
