import { useLeaderboard } from '@/hooks/useReports';
import { Card } from '@/components/ui/card';

export function LeaderboardPage() {
  const { data, isLoading } = useLeaderboard();
  if (isLoading) return <p>Đang tải…</p>;
  const sales = data?.sales ?? [];

  const top3 = sales.slice(0, 3);
  const rest = sales.slice(3);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">🏆 Bảng xếp hạng</h1>

      {top3.length > 0 && (
        <div className="grid grid-cols-3 gap-4 text-center">
          {top3.map((s: any, i: number) => (
            <Card key={s.saleId} className="p-4">
              <div className="text-3xl">{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</div>
              <div className="mt-2 font-semibold">{s.displayName}</div>
              <div className="text-lg font-bold text-green-600">{s.purchased} xe</div>
              <div className="text-sm text-muted-foreground">{s.closeRate}%</div>
            </Card>
          ))}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border bg-background">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Sale</th>
              <th className="px-3 py-2">Tổng KH</th>
              <th className="px-3 py-2">Đã chốt</th>
              <th className="px-3 py-2">Tỉ lệ</th>
              <th className="px-3 py-2">Xếp hạng</th>
            </tr>
          </thead>
          <tbody>
            {sales.map((s: any, i: number) => (
              <tr key={s.saleId} className="border-t">
                <td className="px-3 py-2">{i + 1}</td>
                <td className="px-3 py-2 font-medium">{s.displayName}</td>
                <td className="px-3 py-2">{s.total}</td>
                <td className="px-3 py-2 text-green-600 font-semibold">{s.purchased}</td>
                <td className="px-3 py-2">{s.closeRate}%</td>
                <td className="px-3 py-2">{s.rank}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rest.length === 0 && sales.length === 0 && (
        <p className="text-center text-muted-foreground">Chưa có dữ liệu xếp hạng.</p>
      )}
    </div>
  );
}
