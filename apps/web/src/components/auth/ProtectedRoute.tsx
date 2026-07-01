import type { ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Navigate } from '@tanstack/react-router';

interface Props {
  children: ReactNode;
}

export function ProtectedRoute({ children }: Props) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="p-8 text-muted-foreground">Đang tải…</div>;
  }

  if (!user) {
    const from = window.location.pathname + window.location.search;
    const safeFrom = from && from !== '/' && from.startsWith('/') ? from : undefined;
    return <Navigate to="/login" search={safeFrom ? { from: safeFrom } : undefined} />;
  }

  // Không còn ép đổi mật khẩu: đăng nhập xong vào thẳng dashboard.
  return <>{children}</>;
}
