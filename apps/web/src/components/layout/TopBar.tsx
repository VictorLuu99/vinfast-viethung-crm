import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { LogOut } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import logoSrc from '@/assets/logo.png';

export function TopBar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    void navigate({ to: '/login' });
  }

  return (
    <header className="flex h-14 items-center justify-between border-b bg-background px-6">
      <div className="flex items-center gap-2 font-semibold">
        <img src={logoSrc} alt="VinFast Việt Hùng" className="h-8 w-auto" />
        <span>CRM VinFast Việt Hùng</span>
      </div>
      <div className="flex items-center gap-4 text-sm">
        <span className="text-muted-foreground">
          {user?.displayName} ({user?.role})
        </span>
        <Button variant="ghost" size="sm" onClick={() => void handleLogout()}>
          <LogOut className="mr-2 h-4 w-4" /> Đăng xuất
        </Button>
      </div>
    </header>
  );
}
