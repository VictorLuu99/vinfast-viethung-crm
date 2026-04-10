import { useAuth } from '@/hooks/useAuth';
import { useFollowUpNeeded, useLeaderboard } from '@/hooks/useReports';
import { ActionNeeded } from '@/components/dashboard/ActionNeeded';
import { Card } from '@/components/ui/card';
import { TrendingUp, Users, Target } from 'lucide-react';

export function DashboardSale() {
  const { user } = useAuth();
  const followUp = useFollowUpNeeded();
  const leaderboard = useLeaderboard();

  const myRank = leaderboard.data?.sales?.find((s: any) => s.saleId === user?.id);

  return (
    <div className="space-y-4 md:space-y-6">
      <h1 className="text-lg md:text-2xl font-bold">Xin chao, {user?.fullName}</h1>

      {followUp.data && <ActionNeeded followUp={followUp.data} />}

      <Card className="p-4">
        <h2 className="mb-3 font-semibold text-sm md:text-base">Thanh tich thang</h2>
        {myRank ? (
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-muted/50 p-3">
              <Users className="mx-auto h-4 w-4 text-muted-foreground mb-1" />
              <div className="text-xl md:text-2xl font-bold">{myRank.total}</div>
              <div className="text-xs text-muted-foreground">Lead</div>
            </div>
            <div className="rounded-lg bg-green-50 p-3">
              <TrendingUp className="mx-auto h-4 w-4 text-green-600 mb-1" />
              <div className="text-xl md:text-2xl font-bold text-green-600">{myRank.purchased}</div>
              <div className="text-xs text-muted-foreground">Chot</div>
            </div>
            <div className="rounded-lg bg-blue-50 p-3">
              <Target className="mx-auto h-4 w-4 text-blue-600 mb-1" />
              <div className="text-xl md:text-2xl font-bold">{myRank.closeRate}%</div>
              <div className="text-xs text-muted-foreground">{myRank.rank}</div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Chua co du lieu</p>
        )}
      </Card>
    </div>
  );
}
