import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { LogOut, Menu } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import logoSrc from '@/assets/logo.png';

interface Props {
  onMenuToggle: () => void;
}

export function TopBar({ onMenuToggle }: Props) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    void navigate({ to: '/login' });
  }

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b bg-background px-3 md:px-6 safe-top safe-left safe-right">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden h-9 w-9"
          onClick={onMenuToggle}
          aria-label="Menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <img src={logoSrc} alt="VinFast Viet Hung" className="h-8 w-auto" />
        <span className="hidden sm:inline font-semibold text-sm md:text-base">
          CRM VinFast Viet Hung
        </span>
      </div>
      <div className="flex items-center gap-2 md:gap-4 text-sm">
        <span className="hidden sm:inline text-muted-foreground truncate max-w-[180px]">
          {user?.displayName}
        </span>
        <span className="sm:hidden text-muted-foreground text-xs truncate max-w-[100px]">
          {user?.displayName}
        </span>
        <Button variant="ghost" size="sm" onClick={() => void handleLogout()} className="h-9 px-2 md:px-3">
          <LogOut className="h-4 w-4 md:mr-2" />
          <span className="hidden md:inline">Đăng xuất</span>
        </Button>
      </div>
    </header>
  );
}
