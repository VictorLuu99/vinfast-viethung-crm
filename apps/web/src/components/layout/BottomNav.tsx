import { Link, useRouterState } from '@tanstack/react-router';
import { Home, List, ShoppingCart, CheckSquare, Menu } from 'lucide-react';
import { cn } from '@/lib/utils';

interface NavEntry {
  to: string;
  label: string;
  icon: typeof Home;
}

const BOTTOM_NAV_ENTRIES: NavEntry[] = [
  { to: '/', label: 'Tổng quan', icon: Home },
  { to: '/leads', label: 'Lead', icon: List },
  { to: '/orders', label: 'Đơn hàng', icon: ShoppingCart },
  { to: '/tasks', label: 'Hoạt động', icon: CheckSquare },
];

interface BottomNavProps {
  onMorePress: () => void;
}

export function BottomNav({ onMorePress }: BottomNavProps) {
  const routerState = useRouterState();
  const pathname = routerState.location.pathname;

  return (
    <nav
      className={cn(
        'md:hidden fixed bottom-0 inset-x-0 z-30',
        'flex items-stretch border-t bg-background',
        'safe-bottom',
      )}
      aria-label="Điều hướng chính"
    >
      {BOTTOM_NAV_ENTRIES.map(({ to, label, icon: Icon }) => {
        const isActive = to === '/' ? pathname === '/' : pathname.startsWith(to);
        return (
          <Link
            key={to}
            to={to as '/'}
            className={cn(
              'flex flex-1 flex-col items-center justify-center gap-0.5 py-2 px-1',
              'text-[10px] font-medium transition-colors duration-fast',
              'press',
              isActive
                ? 'text-primary'
                : 'text-muted-foreground hover:text-foreground',
            )}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className={cn('relative flex items-center justify-center')}>
              {isActive && (
                <span className="absolute -inset-1 rounded-full bg-primary-tint" />
              )}
              <Icon
                className={cn(
                  'h-5 w-5 relative z-10 transition-transform duration-fast',
                  isActive && 'scale-110',
                )}
                strokeWidth={isActive ? 2.5 : 1.75}
              />
            </span>
            <span className="leading-none">{label}</span>
          </Link>
        );
      })}

      {/* "More" opens full sidebar */}
      <button
        className={cn(
          'flex flex-1 flex-col items-center justify-center gap-0.5 py-2 px-1',
          'text-[10px] font-medium text-muted-foreground hover:text-foreground',
          'transition-colors duration-fast press',
        )}
        onClick={onMorePress}
        aria-label="Xem thêm"
      >
        <Menu className="h-5 w-5" strokeWidth={1.75} />
        <span className="leading-none">Khác</span>
      </button>
    </nav>
  );
}
