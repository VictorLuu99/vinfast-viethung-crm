import { useState, useMemo } from 'react';
import { useDashboard, useSalesPerformance, useMarketingPerformance } from '@/hooks/useReports';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import { LeadsBySaleChart } from '@/components/stats/LeadsBySaleChart';
import { CloseRateChart } from '@/components/stats/CloseRateChart';
import { CareQualityChart } from '@/components/stats/CareQualityChart';
import { LeadsByMarketingChart } from '@/components/stats/LeadsByMarketingChart';

type Preset = 'week' | 'month' | 'quarter' | 'year';

function getDateRange(preset: Preset): { dateFrom: number; dateTo: number } {
  const now = new Date();
  const dateTo = Date.now();
  let dateFrom: number;

  switch (preset) {
    case 'week': {
      const day = now.getDay();
      const diff = day === 0 ? 6 : day - 1;
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diff);
      dateFrom = monday.getTime();
      break;
    }
    case 'month':
      dateFrom = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      break;
    case 'quarter': {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      dateFrom = new Date(now.getFullYear(), qMonth, 1).getTime();
      break;
    }
    case 'year':
      dateFrom = new Date(now.getFullYear(), 0, 1).getTime();
      break;
  }

  return { dateFrom, dateTo };
}

const PRESETS: { key: Preset; label: string }[] = [
  { key: 'week', label: 'Tuần này' },
  { key: 'month', label: 'Tháng này' },
  { key: 'quarter', label: 'Quý này' },
  { key: 'year', label: 'Năm nay' },
];

export function StatsPage() {
  const { user } = useAuth();
  const [preset, setPreset] = useState<Preset>('month');
  const [branchId, setBranchId] = useState<string | undefined>();
  const { dateFrom, dateTo } = useMemo(() => getDateRange(preset), [preset]);

  const canFilterBranch = user?.role === 'super_admin' || user?.role === 'marketing';

  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<{ branches: Array<{ id: string; code: string; name: string }> }>('/branches'),
    enabled: canFilterBranch,
  });

  const params = { branchId, dateFrom, dateTo };
  const dashboard = useDashboard(params);
  const salesPerf = useSalesPerformance(params);
  const mktPerf = useMarketingPerformance(params);

  const isLoading = dashboard.isLoading || salesPerf.isLoading || mktPerf.isLoading;

  const avgCareScore = useMemo(() => {
    const sales = salesPerf.data?.sales ?? [];
    if (sales.length === 0) return 0;
    const total = sales.reduce((sum: number, s: any) => {
      const care = ((s.noteRate ?? 0) + (100 - (s.staleRate ?? 0))) / 2;
      return sum + care;
    }, 0);
    return parseFloat((total / sales.length).toFixed(1));
  }, [salesPerf.data]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Thống kê</h1>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border bg-card p-1">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => setPreset(p.key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                preset === p.key
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {canFilterBranch && (
          <select
            value={branchId ?? ''}
            onChange={(e) => setBranchId(e.target.value || undefined)}
            className="rounded-lg border bg-card px-3 py-2 text-sm"
          >
            <option value="">Tất cả chi nhánh</option>
            {(branches.data?.branches ?? []).map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        )}
      </div>

      {/* KPI Cards */}
      <div className="flex gap-4 overflow-x-auto pb-2">
        {[
          { label: 'Tổng Lead', value: dashboard.data?.totals?.totalLeads ?? 0, color: 'text-blue-500' },
          { label: 'Tỷ lệ chốt TB', value: `${dashboard.data?.totals?.closeRate ?? 0}%`, color: 'text-green-500' },
          { label: 'Chăm tốt TB', value: `${avgCareScore}%`, color: 'text-amber-500' },
        ].map((kpi) => (
          <div key={kpi.label} className="min-w-[140px] rounded-xl border bg-card p-4 text-center">
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{kpi.label}</div>
            <div className={`mt-1 text-2xl font-bold ${kpi.color}`}>
              {isLoading ? '—' : kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 text-sm font-semibold text-blue-500">Lead theo Sale</h3>
          <LeadsBySaleChart data={salesPerf.data?.sales ?? []} isLoading={isLoading} />
        </div>
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 text-sm font-semibold text-green-500">Tỷ lệ chốt</h3>
          <CloseRateChart data={salesPerf.data?.sales ?? []} isLoading={isLoading} />
        </div>
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 text-sm font-semibold text-purple-500">Lead theo Marketing</h3>
          <LeadsByMarketingChart data={mktPerf.data?.data ?? []} isLoading={isLoading} />
        </div>
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 text-sm font-semibold text-amber-500">Chăm khách tốt</h3>
          <CareQualityChart data={salesPerf.data?.sales ?? []} isLoading={isLoading} />
        </div>
      </div>
    </div>
  );
}
