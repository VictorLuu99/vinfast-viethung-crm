import { useState } from 'react';
import { Target, Plus, Pencil, Trash2, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import {
  useTargets,
  useProgress,
  useCreateTarget,
  useUpdateTarget,
  useDeleteTarget,
} from '@/hooks/useKpi';
import type { KpiTarget } from '@/hooks/useKpi';
import { currentPeriod } from '@crm/shared';
import { useSalesWithLoad } from '@/hooks/useSales';

// -----------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------

function formatMetric(metric: 'orders_count' | 'revenue', value: number): string {
  if (metric === 'revenue') {
    return value.toLocaleString('vi-VN') + '₫';
  }
  return `${value} xe`;
}

function metricLabel(metric: 'orders_count' | 'revenue'): string {
  return metric === 'orders_count' ? 'Số xe' : 'Doanh thu';
}

function ProgressBar({ percent }: { percent: number }) {
  const clamped = Math.min(100, Math.max(0, percent));
  const color = clamped >= 100 ? 'bg-green-500' : clamped >= 70 ? 'bg-blue-500' : 'bg-amber-400';
  return (
    <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
      <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}

// -----------------------------------------------------------------------
// Create / Edit dialog
// -----------------------------------------------------------------------
interface TargetDialogProps {
  open: boolean;
  onClose: () => void;
  period: string;
  editTarget?: KpiTarget | null;
  sales: Array<{ id: string; displayName: string }>;
}

function TargetDialog({ open, onClose, period, editTarget, sales }: TargetDialogProps) {
  const createMutation = useCreateTarget();
  const updateMutation = useUpdateTarget();

  const [form, setForm] = useState(() => ({
    period: editTarget?.period ?? period,
    scope: (editTarget?.scope ?? 'sale') as 'sale' | 'branch',
    scopeId: editTarget?.scopeId ?? '',
    metric: (editTarget?.metric ?? 'orders_count') as 'orders_count' | 'revenue',
    targetValue: editTarget?.targetValue ?? 0,
  }));

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editTarget) {
      await updateMutation.mutateAsync({ id: editTarget.id, targetValue: form.targetValue });
    } else {
      await createMutation.mutateAsync(form);
    }
    onClose();
  }

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editTarget ? 'Sửa mục tiêu KPI' : 'Thêm mục tiêu KPI'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="space-y-1">
            <Label>Tháng</Label>
            <Input
              type="month"
              value={form.period}
              onChange={(e) => set('period', e.target.value)}
              disabled={!!editTarget}
              required
            />
          </div>

          {!editTarget && (
            <>
              <div className="space-y-1">
                <Label>Phạm vi</Label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={form.scope}
                  onChange={(e) => set('scope', e.target.value as 'sale' | 'branch')}
                >
                  <option value="sale">Nhân viên sale</option>
                  <option value="branch">Chi nhánh</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label>{form.scope === 'sale' ? 'Nhân viên' : 'Chi nhánh'}</Label>
                {form.scope === 'sale' ? (
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={form.scopeId}
                    onChange={(e) => set('scopeId', e.target.value)}
                    required
                  >
                    <option value="">-- Chọn --</option>
                    {sales.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.displayName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    placeholder="Mã chi nhánh (cs1, cs2...)"
                    value={form.scopeId}
                    onChange={(e) => set('scopeId', e.target.value)}
                    required
                  />
                )}
              </div>

              <div className="space-y-1">
                <Label>Chỉ tiêu</Label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={form.metric}
                  onChange={(e) => set('metric', e.target.value as 'orders_count' | 'revenue')}
                >
                  <option value="orders_count">Số xe bán được</option>
                  <option value="revenue">Doanh thu</option>
                </select>
              </div>
            </>
          )}

          <div className="space-y-1">
            <Label>Mục tiêu ({editTarget ? metricLabel(editTarget.metric) : metricLabel(form.metric)})</Label>
            <Input
              type="number"
              min={0}
              value={form.targetValue}
              onChange={(e) => set('targetValue', Number(e.target.value))}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Đang lưu...' : editTarget ? 'Cập nhật' : 'Thêm mục tiêu'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// -----------------------------------------------------------------------
// Mục tiêu tab (admin/super_admin only)
// -----------------------------------------------------------------------
function TargetsTab({ period, isAdmin }: { period: string; isAdmin: boolean }) {
  const { data, isLoading } = useTargets(period);
  const deleteMutation = useDeleteTarget();
  const { data: salesData } = useSalesWithLoad();
  const sales = salesData?.sales ?? [];

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<KpiTarget | null>(null);

  const targets = data?.targets ?? [];

  if (isLoading) return <p className="text-muted-foreground">Đang tải...</p>;

  return (
    <div className="space-y-4">
      {isAdmin && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => { setEditTarget(null); setDialogOpen(true); }}>
            <Plus className="h-4 w-4 mr-1" />
            Thêm mục tiêu
          </Button>
        </div>
      )}

      {targets.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border bg-card p-12 text-center">
          <Target className="h-8 w-8 text-muted-foreground/50 mb-2" />
          <p className="text-muted-foreground">Chưa có mục tiêu KPI nào trong tháng này.</p>
        </div>
      ) : (
        <div className="rounded-xl border bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">Đối tượng</th>
                <th className="px-4 py-3 font-medium">Phạm vi</th>
                <th className="px-4 py-3 font-medium">Chỉ tiêu</th>
                <th className="px-4 py-3 font-medium">Mục tiêu</th>
                {isAdmin && <th className="px-4 py-3 font-medium"></th>}
              </tr>
            </thead>
            <tbody>
              {targets.map((t) => (
                <tr key={t.id} className="border-t hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">{t.scopeId}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                      t.scope === 'branch' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                    }`}>
                      {t.scope === 'branch' ? 'Chi nhánh' : 'Cá nhân'}
                    </span>
                  </td>
                  <td className="px-4 py-3">{metricLabel(t.metric)}</td>
                  <td className="px-4 py-3 font-semibold">{formatMetric(t.metric, t.targetValue)}</td>
                  {isAdmin && (
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <button
                          onClick={() => { setEditTarget(t); setDialogOpen(true); }}
                          className="rounded p-1 hover:bg-muted"
                          title="Sửa"
                        >
                          <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                        </button>
                        <button
                          onClick={() => deleteMutation.mutate(t.id)}
                          className="rounded p-1 hover:bg-muted"
                          title="Xoá"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-400" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <TargetDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        period={period}
        editTarget={editTarget}
        sales={sales}
      />
    </div>
  );
}

// -----------------------------------------------------------------------
// Tiến độ tab
// -----------------------------------------------------------------------
function ProgressTab({ period, scopeFilter }: { period: string; scopeFilter?: string }) {
  const { data, isLoading } = useProgress(period, scopeFilter);
  const items = data?.progress ?? [];

  if (isLoading) return <p className="text-muted-foreground">Đang tải...</p>;

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border bg-card p-12 text-center">
        <TrendingUp className="h-8 w-8 text-muted-foreground/50 mb-2" />
        <p className="text-muted-foreground">Chưa có dữ liệu tiến độ KPI.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {items.map((item) => (
        <Card key={item.targetId} className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-semibold text-sm truncate">{item.scopeName}</p>
              <p className="text-xs text-muted-foreground">
                {item.scope === 'branch' ? 'Chi nhánh' : 'Cá nhân'} · {metricLabel(item.metric)}
              </p>
            </div>
            <span className={`text-lg font-bold tabular-nums shrink-0 ${
              item.percent >= 100 ? 'text-green-600' : item.percent >= 70 ? 'text-blue-600' : 'text-amber-500'
            }`}>
              {item.percent}%
            </span>
          </div>

          <ProgressBar percent={item.percent} />

          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Thực tế: {formatMetric(item.metric, item.actual)}</span>
            <span>Mục tiêu: {formatMetric(item.metric, item.targetValue)}</span>
          </div>
        </Card>
      ))}
    </div>
  );
}

// -----------------------------------------------------------------------
// Page
// -----------------------------------------------------------------------
type Tab = 'targets' | 'progress';

export function KPIPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const isSale = user?.role === 'sale';

  const [period, setPeriod] = useState(currentPeriod());
  const [tab, setTab] = useState<Tab>(isSale ? 'progress' : 'targets');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="flex items-center gap-2">
          <Target className="h-5 w-5 text-primary" />
          <h1 className="text-lg md:text-2xl font-bold">Mục tiêu / KPI</h1>
        </div>
        <Input
          type="month"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="w-auto"
        />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b">
        {isAdmin && (
          <button
            onClick={() => setTab('targets')}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              tab === 'targets'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Mục tiêu
          </button>
        )}
        <button
          onClick={() => setTab('progress')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            tab === 'progress'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          Tiến độ
        </button>
      </div>

      {tab === 'targets' && isAdmin && (
        <TargetsTab period={period} isAdmin={isAdmin} />
      )}
      {tab === 'progress' && (
        <ProgressTab
          period={period}
          scopeFilter={isSale ? 'sale' : undefined}
        />
      )}
    </div>
  );
}
