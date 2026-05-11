import { Link } from '@tanstack/react-router';
import {
  Home,
  List,
  Trophy,
  HeartPulse,
  MessageCircle,
  Users,
  Building2,
  Settings,
  BookOpen,
  Car,
  X,
  BarChart3,
  Boxes,
  Package,
  ArrowRightLeft,
  History,
  Tag,
  FileText,
  ShoppingCart,
  CheckSquare,
  LayoutDashboard,
  Target,
  FileBarChart,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import logoSrc from '@/assets/logo.png';

interface NavItem {
  to:
    | '/'
    | '/dashboard'
    | '/leads'
    | '/follow-up'
    | '/leaderboard'
    | '/stats'
    | '/bind-telegram'
    | '/admin/users'
    | '/admin/branches'
    | '/admin/settings'
    | '/admin/vehicle-models'
    | '/admin/accessories'
    | '/inventory'
    | '/inventory/transfers'
    | '/inventory/movements'
    | '/guide'
    | '/admin/price-policies'
    | '/quotes'
    | '/orders'
    | '/tasks'
    | '/customers'
    | '/kpi'
    | '/reports';
  label: string;
  icon: typeof Home;
  roles: Array<'super_admin' | 'admin' | 'marketing' | 'sale'>;
  group?: 'main' | 'admin' | 'other';
}

const NAV: NavItem[] = [
  { to: '/', label: 'Tổng quan', icon: Home, roles: ['super_admin', 'admin', 'marketing', 'sale'], group: 'main' },
  { to: '/leads', label: 'Lead', icon: List, roles: ['super_admin', 'admin', 'marketing', 'sale'], group: 'main' },
  {
    to: '/quotes',
    label: 'Báo giá',
    icon: FileText,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'main',
  },
  {
    to: '/orders',
    label: 'Đơn hàng',
    icon: ShoppingCart,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'main',
  },
  {
    to: '/tasks',
    label: 'Hoạt động',
    icon: CheckSquare,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'main',
  },
  {
    to: '/customers',
    label: 'Khách hàng',
    icon: Users,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'main',
  },
  {
    to: '/follow-up',
    label: 'Cần chăm sóc',
    icon: HeartPulse,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'main',
  },
  {
    to: '/leaderboard',
    label: 'Xếp hạng',
    icon: Trophy,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'main',
  },
  {
    to: '/kpi',
    label: 'KPI',
    icon: Target,
    roles: ['super_admin', 'admin', 'sale'],
    group: 'main',
  },
  {
    to: '/stats',
    label: 'Thống kê',
    icon: BarChart3,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'main',
  },
  {
    to: '/dashboard',
    label: 'Báo cáo tổng quan',
    icon: LayoutDashboard,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'main',
  },
  {
    to: '/reports',
    label: 'Báo cáo chi tiết',
    icon: FileBarChart,
    roles: ['super_admin', 'admin', 'sale'],
    group: 'main',
  },
  {
    to: '/bind-telegram',
    label: 'Telegram',
    icon: MessageCircle,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'other',
  },
  { to: '/admin/users', label: 'Nhân sự', icon: Users, roles: ['super_admin', 'admin'], group: 'admin' },
  { to: '/admin/branches', label: 'Cơ sở', icon: Building2, roles: ['super_admin'], group: 'admin' },
  {
    to: '/admin/vehicle-models',
    label: 'Dòng xe',
    icon: Car,
    roles: ['super_admin', 'admin'],
    group: 'admin',
  },
  {
    to: '/admin/accessories',
    label: 'Phụ kiện',
    icon: Package,
    roles: ['super_admin', 'admin'],
    group: 'admin',
  },
  {
    to: '/inventory',
    label: 'Tồn kho',
    icon: Boxes,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'admin',
  },
  {
    to: '/inventory/transfers',
    label: 'Phiếu chuyển',
    icon: ArrowRightLeft,
    roles: ['super_admin', 'admin'],
    group: 'admin',
  },
  {
    to: '/inventory/movements',
    label: 'Lịch sử kho',
    icon: History,
    roles: ['super_admin', 'admin'],
    group: 'admin',
  },
  {
    to: '/admin/price-policies',
    label: 'Chính sách giá',
    icon: Tag,
    roles: ['super_admin', 'admin'],
    group: 'admin',
  },
  { to: '/admin/settings', label: 'Cài đặt', icon: Settings, roles: ['super_admin'], group: 'admin' },
  {
    to: '/guide',
    label: 'Hướng dẫn',
    icon: BookOpen,
    roles: ['super_admin', 'admin', 'marketing', 'sale'],
    group: 'other',
  },
];

interface SidebarProps {
  onNavigate: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const { user } = useAuth();
  if (!user) return null;
  const items = NAV.filter((i) => i.roles.includes(user.role));

  const mainItems = items.filter((i) => i.group === 'main');
  const adminItems = items.filter((i) => i.group === 'admin');
  const otherItems = items.filter((i) => i.group === 'other');

  function NavLink({ item }: { item: NavItem }) {
    const Icon = item.icon;
    return (
      <Link
        key={item.to}
        to={item.to}
        onClick={onNavigate}
        className={cn(
          'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-foreground/80 transition-colors hover:bg-accent hover:text-foreground',
        )}
        activeProps={{ className: 'bg-primary/10 text-primary font-semibold hover:bg-primary/10' }}
      >
        <Icon className="h-4 w-4 shrink-0" />
        {item.label}
      </Link>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Mobile header */}
      <div className="flex items-center gap-2 p-4 md:hidden border-b">
        <img src={logoSrc} alt="VinFast Viet Hung" className="h-8 w-auto" />
        <span className="font-semibold text-sm">CRM VinFast</span>
        <button
          onClick={onNavigate}
          className="ml-auto rounded-lg p-1.5 hover:bg-muted"
          aria-label="Đóng menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex flex-col gap-1 p-3 overflow-y-auto flex-1 scrollbar-thin">
        {mainItems.map((item) => (
          <NavLink key={item.to} item={item} />
        ))}

        {adminItems.length > 0 && (
          <>
            <div className="mt-4 mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Quản lý
            </div>
            {adminItems.map((item) => (
              <NavLink key={item.to} item={item} />
            ))}
          </>
        )}

        {otherItems.length > 0 && (
          <>
            <div className="mt-4 mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Khác
            </div>
            {otherItems.map((item) => (
              <NavLink key={item.to} item={item} />
            ))}
          </>
        )}
      </nav>

      {/* User info at bottom on mobile */}
      <div className="border-t p-3 md:hidden">
        <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm">
            {user.displayName?.charAt(0)?.toUpperCase() ?? 'U'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium truncate">{user.displayName}</div>
            <div className="text-xs text-muted-foreground">{user.role}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
