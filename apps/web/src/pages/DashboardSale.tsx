import { useAuth } from '@/hooks/useAuth';
import { useFollowUpNeeded, useLeaderboard } from '@/hooks/useReports';
import { ActionNeeded } from '@/components/dashboard/ActionNeeded';
import { Card } from '@/components/ui/card';

export function DashboardSale() {
  const { user } = useAuth();
  const followUp = useFollowUpNeeded();
  const leaderboard = useLeaderboard();

  const myRank = leaderboard.data?.sales?.find((s: any) => s.saleId === user?.id);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Xin chào, {user?.fullName}</h1>

      {followUp.data && <ActionNeeded followUp={followUp.data} />}

      <Card className="p-4">
        <h2 className="mb-2 font-semibold">Thành tích tháng</h2>
        {myRank ? (
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold">{myRank.total}</div>
              <div className="text-xs text-muted-foreground">Lead</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-green-600">{myRank.purchased}</div>
              <div className="text-xs text-muted-foreground">Chốt</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{myRank.closeRate}%</div>
              <div className="text-xs text-muted-foreground">{myRank.rank}</div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Chưa có dữ liệu</p>
        )}
      </Card>
    </div>
  );
}
