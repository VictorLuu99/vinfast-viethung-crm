import {
  createRouter,
  createRoute,
  createRootRoute,
  Outlet,
} from '@tanstack/react-router';
import { LoginPage } from '@/pages/LoginPage';
import { ChangePasswordPage } from '@/pages/ChangePasswordPage';
import { LeadsPage } from '@/pages/LeadsPage';
import { HomePage } from '@/pages/HomePage';
import { LeaderboardPage } from '@/pages/LeaderboardPage';
import { FollowUpPage } from '@/pages/FollowUpPage';
import { BindTelegramPage } from '@/pages/BindTelegramPage';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { UsersAdminPage } from '@/pages/UsersAdminPage';
import { BranchesAdminPage } from '@/pages/BranchesAdminPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { GuidePage } from '@/pages/GuidePage';
import { VehicleModelsAdminPage } from '@/pages/VehicleModelsAdminPage';
import { AccessoriesAdminPage } from '@/pages/AccessoriesAdminPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { InventoryTransfersPage } from '@/pages/InventoryTransfersPage';
import { InventoryMovementsPage } from '@/pages/InventoryMovementsPage';
import { StatsPage } from '@/pages/StatsPage';
import { PricePoliciesAdminPage } from '@/pages/PricePoliciesAdminPage';
import { QuotesPage } from '@/pages/QuotesPage';
import { OrdersPage } from '@/pages/OrdersPage';
import { TasksPage } from '@/pages/TasksPage';
import { CustomersListPage } from '@/pages/CustomersListPage';
import { CustomerDetailPage } from '@/pages/CustomerDetailPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { KPIPage } from '@/pages/KPIPage';
import { ReportsPage } from '@/pages/ReportsPage';

const rootRoute = createRootRoute({ component: () => <Outlet /> });

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginPage,
  validateSearch: (search): { from?: string } => ({
    from: typeof search.from === 'string' ? search.from : undefined,
  }),
});

const changePasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/change-password',
  component: () => (
    <ProtectedRoute allowMustChange>
      <ChangePasswordPage />
    </ProtectedRoute>
  ),
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  component: () => (
    <ProtectedRoute>
      <AppShell>
        <Outlet />
      </AppShell>
    </ProtectedRoute>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  component: HomePage,
});

const leadsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/leads',
  component: LeadsPage,
});

const bindTelegramRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/bind-telegram',
  component: BindTelegramPage,
});

const leaderboardRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/leaderboard',
  component: LeaderboardPage,
});

const followUpRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/follow-up',
  component: FollowUpPage,
});

const statsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/stats',
  component: StatsPage,
});

const usersAdminRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/users',
  component: UsersAdminPage,
});

const branchesAdminRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/branches',
  component: BranchesAdminPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/settings',
  component: SettingsPage,
});

const vehicleModelsAdminRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/vehicle-models',
  component: VehicleModelsAdminPage,
});

const accessoriesAdminRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/accessories',
  component: AccessoriesAdminPage,
});

const inventoryRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/inventory',
  component: InventoryPage,
});

const inventoryTransfersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/inventory/transfers',
  component: InventoryTransfersPage,
});

const inventoryMovementsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/inventory/movements',
  component: InventoryMovementsPage,
});

const guideRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/guide',
  component: GuidePage,
});

const pricePoliciesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/price-policies',
  component: PricePoliciesAdminPage,
});

const quotesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/quotes',
  component: QuotesPage,
});

const ordersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/orders',
  component: OrdersPage,
});

const tasksRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/tasks',
  component: TasksPage,
});

const customersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/customers',
  component: CustomersListPage,
});

const customerDetailRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/customers/$id',
  component: function CustomerDetailWrapper() {
    const { id } = customerDetailRoute.useParams();
    return <CustomerDetailPage id={id} />;
  },
});

const dashboardRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/dashboard',
  component: DashboardPage,
});

const kpiRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/kpi',
  component: KPIPage,
});

const reportsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/reports',
  component: ReportsPage,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  changePasswordRoute,
  appRoute.addChildren([
    indexRoute,
    leadsRoute,
    bindTelegramRoute,
    leaderboardRoute,
    followUpRoute,
    statsRoute,
    usersAdminRoute,
    branchesAdminRoute,
    settingsRoute,
    vehicleModelsAdminRoute,
    accessoriesAdminRoute,
    inventoryRoute,
    inventoryTransfersRoute,
    inventoryMovementsRoute,
    guideRoute,
    pricePoliciesRoute,
    quotesRoute,
    ordersRoute,
    tasksRoute,
    customersRoute,
    customerDetailRoute,
    dashboardRoute,
    kpiRoute,
    reportsRoute,
  ]),
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
