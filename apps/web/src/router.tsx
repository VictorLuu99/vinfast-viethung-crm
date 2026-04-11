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
import { StatsPage } from '@/pages/StatsPage';

const rootRoute = createRootRoute({ component: () => <Outlet /> });

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginPage,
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

const guideRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/guide',
  component: GuidePage,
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
    guideRoute,
  ]),
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
