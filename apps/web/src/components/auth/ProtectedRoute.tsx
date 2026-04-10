import type { ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Navigate } from '@tanstack/react-router';

interface Props {
  children: ReactNode;
  /** When true, allow access even if mustChangePassword=true (used by the change-password page itself). */
  allowMustChange?: boolean;
}

export function ProtectedRoute({ children, allowMustChange }: Props) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="p-8 text-muted-foreground">Đang tải…</div>;
  }

  if (!user) {
    return <Navigate to="/login" />;
  }

  if (user.mustChangePassword && !allowMustChange) {
    return <Navigate to="/change-password" />;
  }

  return <>{children}</>;
}
