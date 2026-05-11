import { Link } from '@tanstack/react-router';
import { motion } from 'framer-motion';
import {
  CheckSquare,
  Users,
  FileText,
  ShoppingCart,
  TrendingUp,
  Package,
  Plus,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useWorkspaceSummary } from '@/hooks/useWorkspaceSummary';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const cardVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: i * 0.05,
      duration: 0.25,
      ease: [0.16, 1, 0.3, 1],
    },
  }),
};

function formatVnd(amount: number): string {
  if (amount >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(1)} tỷ`;
  }
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(0)} tr`;
  }
  return `${amount.toLocaleString('vi-VN')}đ`;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' });
}

function SkeletonCard() {
  return (
    <Card className="animate-pulse">
      <CardHeader>
        <div className="h-4 w-32 rounded bg-muted" />
      </CardHeader>
      <CardContent>
        <div className="h-8 w-16 rounded bg-muted mb-2" />
        <div className="h-3 w-full rounded bg-muted" />
      </CardContent>
    </Card>
  );
}

interface StatRowProps {
  label: string;
  value: number;
  colorClass?: string;
}

function StatRow({ label, value, colorClass }: StatRowProps) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn('font-semibold', colorClass)}>{value}</span>
    </div>
  );
}

export function WorkspacePage() {
  const { user } = useAuth();
  const { data, isLoading } = useWorkspaceSummary();

  const today = formatDate(new Date());
  const isAdminPlus = user?.role === 'super_admin' || user?.role === 'admin';

  if (isLoading) {
    return (
      <div className="space-y-4 md:space-y-6">
        <div>
          <div className="h-6 w-64 rounded bg-muted animate-pulse mb-1" />
          <div className="h-4 w-40 rounded bg-muted animate-pulse" />
        </div>
        <div className="grid grid-cols-12 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="col-span-12 sm:col-span-6 lg:col-span-4">
              <SkeletonCard />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Greeting header */}
      <div className="mb-6 md:mb-8 text-center md:text-left">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">
          Chào, {user?.fullName ?? user?.displayName}
        </h1>
        <p className="text-sm text-muted-foreground capitalize mt-1">{today}</p>
      </div>

      {/* Widget grid */}
      <div className="grid grid-cols-12 gap-4 md:gap-6">

        {/* Tasks today */}
        <motion.div custom={0} initial="hidden" animate="visible" variants={cardVariants} className="col-span-12 sm:col-span-6 lg:col-span-4">
          <Card className="h-full">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <CheckSquare className="h-4 w-4 text-blue-500" />
                  Hoạt động hôm nay
                </CardTitle>
                <Link
                  to="/tasks"
                  className="text-sm font-medium text-primary hover:text-primary/80 inline-flex items-center gap-1"
                >
                  Xem tất cả <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              <div className="stat-number mb-3">{data?.todayTasks.total ?? 0}</div>
              <div className="space-y-1">
                <StatRow label="Hoàn thành" value={data?.todayTasks.done ?? 0} colorClass="text-green-600" />
                <StatRow label="Chờ xử lý" value={data?.todayTasks.pending ?? 0} />
                <StatRow
                  label="Quá hạn"
                  value={data?.todayTasks.overdue ?? 0}
                  colorClass={(data?.todayTasks.overdue ?? 0) > 0 ? 'text-red-600' : undefined}
                />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Active leads */}
        <motion.div custom={1} initial="hidden" animate="visible" variants={cardVariants} className="col-span-12 sm:col-span-6 lg:col-span-4">
          <Card className="h-full">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Users className="h-4 w-4 text-orange-500" />
                  Lead đang xử lý
                </CardTitle>
                <Link
                  to="/leads"
                  className="text-sm font-medium text-primary hover:text-primary/80 inline-flex items-center gap-1"
                >
                  Xem tất cả <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              <div className="stat-number mb-3">{data?.activeLeads.total ?? 0}</div>
              <div className="space-y-1">
                <StatRow label="Chưa liên hệ" value={data?.activeLeads.uncontacted ?? 0} colorClass={(data?.activeLeads.uncontacted ?? 0) > 0 ? 'text-amber-600' : undefined} />
                <StatRow label="Warm" value={data?.activeLeads.warm ?? 0} />
                <StatRow label="Hot" value={data?.activeLeads.hot ?? 0} colorClass={(data?.activeLeads.hot ?? 0) > 0 ? 'text-red-600' : undefined} />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Pending quotes */}
        <motion.div custom={2} initial="hidden" animate="visible" variants={cardVariants} className="col-span-12 sm:col-span-6 lg:col-span-4">
          <Card className="h-full">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <FileText className="h-4 w-4 text-purple-500" />
                  Báo giá đang gửi
                </CardTitle>
                <Link
                  to="/quotes"
                  className="text-sm font-medium text-primary hover:text-primary/80 inline-flex items-center gap-1"
                >
                  Xem chi tiết <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              <div className="stat-number mb-3">{data?.pendingQuotes ?? 0}</div>
              <p className="text-sm text-muted-foreground">
                Báo giá đã gửi, còn hiệu lực
              </p>
            </CardContent>
          </Card>
        </motion.div>

        {/* Processing orders */}
        <motion.div custom={3} initial="hidden" animate="visible" variants={cardVariants} className="col-span-12 sm:col-span-6 lg:col-span-4">
          <Card className="h-full">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-indigo-500" />
                  Đơn hàng đang xử lý
                </CardTitle>
                <Link
                  to="/orders"
                  className="text-sm font-medium text-primary hover:text-primary/80 inline-flex items-center gap-1"
                >
                  Xem chi tiết <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              <div className="stat-number mb-3">
                {(data?.processingOrders.draft ?? 0) + (data?.processingOrders.deposited ?? 0)}
              </div>
              <div className="space-y-1">
                <StatRow label="Nháp" value={data?.processingOrders.draft ?? 0} />
                <StatRow label="Đã đặt cọc" value={data?.processingOrders.deposited ?? 0} colorClass="text-blue-600" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* KPI tháng */}
        <motion.div custom={4} initial="hidden" animate="visible" variants={cardVariants} className="col-span-12 sm:col-span-6 lg:col-span-4">
          <Card className="h-full">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-green-500" />
                  KPI tháng này
                </CardTitle>
                <Link
                  to="/stats"
                  className="text-sm font-medium text-primary hover:text-primary/80 inline-flex items-center gap-1"
                >
                  Xem chi tiết <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              <div className="stat-number mb-1">
                {data?.monthlyKpi.ordersDelivered ?? 0}
              </div>
              <p className="text-xs text-muted-foreground mb-2">đơn đã giao</p>
              <div className="text-lg font-semibold text-green-600 tabular-nums">
                {formatVnd(data?.monthlyKpi.revenue ?? 0)}
              </div>
              <p className="text-xs text-muted-foreground">doanh thu tháng</p>
            </CardContent>
          </Card>
        </motion.div>

        {/* Low stock — admin/super_admin only */}
        {isAdminPlus && (
          <motion.div custom={5} initial="hidden" animate="visible" variants={cardVariants} className="col-span-12 sm:col-span-6 lg:col-span-4">
            <Card className="h-full">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <Package className="h-4 w-4 text-red-500" />
                    Tồn kho thấp
                  </CardTitle>
                  <Link
                    to="/inventory"
                    className="text-sm font-medium text-primary hover:text-primary/80 inline-flex items-center gap-1"
                  >
                    Xem tất cả <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </CardHeader>
              <CardContent>
                {data?.lowStock && data.lowStock.length > 0 ? (
                  <div className="space-y-2">
                    {data.lowStock.slice(0, 5).map((item) => (
                      <div
                        key={`${item.itemType}-${item.itemId}-${item.branchId}`}
                        className="flex items-center justify-between text-sm"
                      >
                        <span className="truncate text-muted-foreground max-w-[70%]">
                          {item.name ?? item.itemId}
                        </span>
                        <span className={cn(
                          'font-semibold ml-2 shrink-0 tabular-nums',
                          item.quantity === 0 ? 'text-red-600' : 'text-amber-600',
                        )}>
                          {item.quantity === 0 ? (
                            <span className="flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" />
                              Hết
                            </span>
                          ) : (
                            `còn ${item.quantity}`
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Không có mặt hàng sắp hết</p>
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}
      </div>

      {/* Quick actions */}
      <div>
        <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
          Thao tác nhanh
        </h2>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/leads"
            className="inline-flex items-center gap-2 rounded-xl border border-border-strong bg-background px-4 py-2 text-sm font-medium hover:bg-card-alt transition-all duration-fast press"
          >
            <Plus className="h-4 w-4" />
            Lead mới
          </Link>
          <Link
            to="/quotes"
            className="inline-flex items-center gap-2 rounded-xl border border-border-strong bg-background px-4 py-2 text-sm font-medium hover:bg-card-alt transition-all duration-fast press"
          >
            <Plus className="h-4 w-4" />
            Báo giá mới
          </Link>
          <Link
            to="/orders"
            className="inline-flex items-center gap-2 rounded-xl border border-border-strong bg-background px-4 py-2 text-sm font-medium hover:bg-card-alt transition-all duration-fast press"
          >
            <Plus className="h-4 w-4" />
            Đơn hàng mới
          </Link>
          <Link
            to="/tasks"
            className="inline-flex items-center gap-2 rounded-xl border border-border-strong bg-background px-4 py-2 text-sm font-medium hover:bg-card-alt transition-all duration-fast press"
          >
            <Plus className="h-4 w-4" />
            Hoạt động mới
          </Link>
        </div>
      </div>
    </div>
  );
}
