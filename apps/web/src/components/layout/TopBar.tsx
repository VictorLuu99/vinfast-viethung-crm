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
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-border bg-background/90 backdrop-blur-xl safe-top safe-left safe-right px-4 md:px-8">
      <div className="flex items-center gap-2 min-w-0">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden shrink-0"
          onClick={onMenuToggle}
          aria-label="Menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <img src={logoSrc} alt="VinFast Viet Hung" className="h-8 w-auto shrink-0" />
        <span className="hidden sm:inline font-semibold text-base md:text-lg truncate">
          CRM VinFast Viet Hung
        </span>
      </div>
      <div className="flex items-center gap-2 md:gap-4 text-sm shrink-0">
        <span className="hidden sm:inline text-muted-foreground text-sm truncate max-w-[180px]">
          {user?.displayName}
        </span>
        <span className="sm:hidden text-muted-foreground text-xs truncate max-w-[100px]">
          {user?.displayName}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void handleLogout()}
          className="h-9 px-2 md:px-3"
        >
          <LogOut className="h-4 w-4 md:mr-2" />
          <span className="hidden md:inline">Đăng xuất</span>
        </Button>
      </div>
    </header>
  );
}
