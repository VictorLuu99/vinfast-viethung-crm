import { useAuth } from '@/hooks/useAuth';
import { DashboardCeo } from './DashboardCeo';
import { DashboardAdmin } from './DashboardAdmin';
import { DashboardMarketing } from './DashboardMarketing';
import { DashboardSale } from './DashboardSale';

export function DashboardPage() {
  const { user } = useAuth();
  if (!user) return null;

  switch (user.role) {
    case 'super_admin':
      return <DashboardCeo />;
    case 'admin':
      return <DashboardAdmin />;
    case 'marketing':
      return <DashboardMarketing />;
    case 'sale':
      return <DashboardSale />;
    default:
      return <DashboardCeo />;
  }
}
