import { Link } from '@tanstack/react-router';
import { Home, List, Trophy, HeartPulse, MessageCircle, Users, Building2, Settings, BookOpen, Car } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

interface NavItem {
  to: '/' | '/leads' | '/follow-up' | '/leaderboard' | '/bind-telegram' | '/admin/users' | '/admin/branches' | '/admin/settings' | '/admin/vehicle-models' | '/guide';
  label: string;
  icon: typeof Home;
  roles: Array<'super_admin' | 'admin' | 'marketing' | 'sale'>;
}

const NAV: NavItem[] = [
  { to: '/', label: 'Tổng quan', icon: Home, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/leads', label: 'Lead', icon: List, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/follow-up', label: 'Cần chăm sóc', icon: HeartPulse, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/leaderboard', label: 'Xếp hạng', icon: Trophy, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/bind-telegram', label: 'Telegram', icon: MessageCircle, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/admin/users', label: 'Nhân sự', icon: Users, roles: ['super_admin', 'admin'] },
  { to: '/admin/branches', label: 'Cơ sở', icon: Building2, roles: ['super_admin'] },
  { to: '/admin/vehicle-models', label: 'Dòng xe', icon: Car, roles: ['super_admin', 'admin'] },
  { to: '/admin/settings', label: 'Cài đặt', icon: Settings, roles: ['super_admin'] },
  { to: '/guide', label: 'Hướng dẫn', icon: BookOpen, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
];

export function Sidebar() {
  const { user } = useAuth();
  if (!user) return null;
  const items = NAV.filter((i) => i.roles.includes(user.role));

  return (
    <aside className="w-60 border-r bg-background p-4">
      <nav className="flex flex-col gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm text-foreground hover:bg-muted',
              )}
              activeProps={{ className: 'bg-muted font-semibold' }}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
