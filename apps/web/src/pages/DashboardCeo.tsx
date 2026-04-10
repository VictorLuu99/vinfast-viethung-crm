import { useDashboard } from '@/hooks/useReports';
import { KpiCards } from '@/components/dashboard/KpiCards';
import { BranchComparison } from '@/components/dashboard/BranchComparison';
import { StatusPipeline } from '@/components/dashboard/StatusPipeline';
import { SourceBreakdown } from '@/components/dashboard/SourceBreakdown';
import { HotspotAlerts } from '@/components/dashboard/HotspotAlerts';

export function DashboardCeo() {
  const { data, isLoading } = useDashboard();
  if (isLoading) return <p className="text-muted-foreground">Dang tai dashboard...</p>;
  if (!data) return null;

  return (
    <div className="space-y-4 md:space-y-6">
      <h1 className="text-lg md:text-2xl font-bold">Tong quan he thong</h1>
      <KpiCards totals={data.totals} />
      {data.branchComparison.length > 0 && <BranchComparison data={data.branchComparison} />}
      <div className="grid gap-4 md:gap-6 md:grid-cols-2">
        <StatusPipeline data={data.statusDistribution} />
        <SourceBreakdown data={data.sourceDistribution} />
      </div>
      <HotspotAlerts followUp={data.followUp} />
    </div>
  );
}
