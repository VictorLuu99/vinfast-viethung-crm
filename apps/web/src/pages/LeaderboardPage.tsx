import { useLeaderboard } from '@/hooks/useReports';
import { useProgress } from '@/hooks/useKpi';
import { Card } from '@/components/ui/card';
import { Trophy, Medal } from 'lucide-react';
import { currentPeriod } from '@crm/shared';

const RANK_COLORS = [
  'from-yellow-400 to-amber-500',
  'from-gray-300 to-gray-400',
  'from-amber-600 to-amber-700',
];

const RANK_BG = [
  'bg-gradient-to-br from-yellow-50 to-amber-50 border-yellow-200',
  'bg-gradient-to-br from-gray-50 to-slate-50 border-gray-200',
  'bg-gradient-to-br from-amber-50 to-orange-50 border-amber-200',
];

function KpiBadge({ percent }: { percent: number | undefined }) {
  if (percent === undefined) return <span className="text-xs text-muted-foreground">—</span>;
  const color = percent >= 100 ? 'text-green-600' : percent >= 70 ? 'text-blue-600' : 'text-amber-500';
  return (
    <span className={`text-xs font-semibold ${color}`}>{percent}%</span>
  );
}

export function LeaderboardPage() {
  const { data, isLoading } = useLeaderboard();
  const { data: kpiData } = useProgress(currentPeriod(), 'sale');

  // Build saleId → KPI orders_count percent map
  const kpiMap = new Map<string, number>();
  for (const item of kpiData?.progress ?? []) {
    if (item.metric === 'orders_count') {
      kpiMap.set(item.scopeId, item.percent);
    }
  }

  if (isLoading) return <p className="text-muted-foreground">Đang tải...</p>;
  const sales = data?.sales ?? [];

  const top3 = sales.slice(0, 3);
  const rest = sales.slice(3);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Trophy className="h-5 w-5 text-yellow-500" />
        <h1 className="text-lg md:text-2xl font-bold">Bảng xếp hạng</h1>
      </div>

      {top3.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {top3.map((s: any, i: number) => (
            <Card key={s.saleId} className={`p-4 text-center ${RANK_BG[i]}`}>
              <div className={`mx-auto h-10 w-10 rounded-full bg-gradient-to-br ${RANK_COLORS[i]} flex items-center justify-center`}>
                <Medal className="h-5 w-5 text-white" />
              </div>
              <div className="mt-2 text-xs text-muted-foreground">#{i + 1}</div>
              <div className="font-semibold truncate">{s.displayName}</div>
              <div className="text-lg font-bold text-green-600">{s.purchased} xe</div>
              <div className="text-sm text-muted-foreground">{s.closeRate}%</div>
              <div className="mt-1 text-xs text-muted-foreground">
                KPI: <KpiBadge percent={kpiMap.get(s.saleId)} />
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Mobile card list for rest */}
      <div className="flex flex-col gap-2 md:hidden">
        {rest.map((s: any, i: number) => (
          <Card key={s.saleId} className="flex items-center gap-3 p-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold">
              {i + 4}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-medium truncate">{s.displayName}</div>
              <div className="text-xs text-muted-foreground">
                {s.total} KH · {s.closeRate}%
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-semibold text-green-600">{s.purchased}</div>
              <div className="text-xs text-muted-foreground">{s.rank}</div>
            </div>
          </Card>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-4 py-3 font-medium">#</th>
              <th className="px-4 py-3 font-medium">Sale</th>
              <th className="px-4 py-3 font-medium">Tổng KH</th>
              <th className="px-4 py-3 font-medium">Đã chốt</th>
              <th className="px-4 py-3 font-medium">Tỉ lệ</th>
              <th className="px-4 py-3 font-medium">Xếp hạng</th>
              <th className="px-4 py-3 font-medium">% KPI</th>
            </tr>
          </thead>
          <tbody>
            {sales.map((s: any, i: number) => (
              <tr key={s.saleId} className="border-t transition-colors hover:bg-muted/30">
                <td className="px-4 py-3 font-bold">{i + 1}</td>
                <td className="px-4 py-3 font-medium">{s.displayName}</td>
                <td className="px-4 py-3">{s.total}</td>
                <td className="px-4 py-3 text-green-600 font-semibold">{s.purchased}</td>
                <td className="px-4 py-3">{s.closeRate}%</td>
                <td className="px-4 py-3">{s.rank}</td>
                <td className="px-4 py-3">
                  <KpiBadge percent={kpiMap.get(s.saleId)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sales.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border bg-card p-12 text-center">
          <Trophy className="h-8 w-8 text-muted-foreground/50 mb-2" />
          <p className="text-muted-foreground">Chưa có dữ liệu xếp hạng.</p>
        </div>
      )}
    </div>
  );
}
