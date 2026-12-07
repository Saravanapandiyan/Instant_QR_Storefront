import { TV_BOARD_ENABLED } from '../config/features';
import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { LoginForm } from '../features/auth/components/LoginForm';
import { RegisterForm } from '../features/auth/components/RegisterForm';
import { PwaLandingPage } from '../features/auth/PwaLandingPage';
import { ImpersonatePage } from '../features/auth/ImpersonatePage';
import { QrLoginPage } from '../features/auth/QrLoginPage';
import { ProtectedRoute } from './ProtectedRoute';
import { PublicRoute } from './PublicRoute';
import { PageGuard } from './PageGuard';
import { NotFoundPage } from '../components/common/NotFoundPage';
import { useAuthStore } from '../store/useAuthStore';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { RestaurantsPage } from '../features/restaurants/RestaurantsPage';
import { StorefrontThemePage } from '../features/theme/StorefrontThemePage';
import { BranchesPage } from '../features/branches/BranchesPage';
import { MenuPage } from '../features/menu/MenuPage';
import { OrdersPage } from '../features/orders/OrdersPage';
import { KdsPage } from '../features/kds/KdsPage';
import { PaymentSettingsPage } from '../features/payments/PaymentSettingsPage';
import { BillingPage } from '../features/billing/BillingPage';
import { StaffPage } from '../features/staff/StaffPage';
import { QuickSetupPage } from '../features/quick-setup/QuickSetupPage';
import { TvDisplayPage } from '../features/tv/TvDisplayPage';
import { AnalyticsPage } from '../features/analytics/AnalyticsPage';
import { OwnerHelpPage } from '../features/help/OwnerHelpPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { usePermissions } from '../hooks/usePermissions';
import { ROUTES } from '../constants/routes';

const ownerBasename = (import.meta.env.BASE_URL || '/owner').replace(/\/+$/, '') || '/owner';

const DashboardRoute: React.FC = () => {
  const { hasPageAccess, getDefaultAccessibleRoute } = usePermissions();
  if (!hasPageAccess(ROUTES.DASHBOARD)) {
    return <Navigate to={getDefaultAccessibleRoute()} replace />;
  }
  return <DashboardPage />;
};

const FallbackRoute: React.FC = () => {
  const { isAuthenticated, token, user } = useAuthStore();
  if (!isAuthenticated || !token || !user) {
    return <Navigate to={ROUTES.AUTH.LOGIN} replace />;
  }
  return <NotFoundPage />;
};

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
};

export const AppRoutes: React.FC = () => {
  return (
    <BrowserRouter basename={ownerBasename}>
      <ScrollToTop />
      <Routes>
        {/* Guest / Public Auth Routes (Redirects to dashboard if already logged in) */}
        <Route element={<PublicRoute />}>
          <Route path={ROUTES.AUTH.WELCOME} element={<PwaLandingPage />} />
          <Route path={ROUTES.AUTH.LOGIN} element={<LoginForm />} />
          <Route path={ROUTES.AUTH.REGISTER} element={<RegisterForm />} />
        </Route>

        {/* Opened from the admin app; replaces any existing session (token arrives in the URL fragment) */}
        <Route path="/auth/impersonate" element={<ImpersonatePage />} />

        {/* Opened from a QR code on another device; replaces any existing session */}
        <Route path={ROUTES.AUTH.QR_LOGIN} element={<QrLoginPage />} />

        {/* Public Kitchen / TV Display Route */}
        <Route path="/tv/:branchId" element={TV_BOARD_ENABLED ? <TvDisplayPage /> : <Navigate to={ROUTES.DASHBOARD} replace />} />

        {/* Protected Owner Routes */}
        <Route element={<ProtectedRoute />}>
          <Route path={ROUTES.DASHBOARD} element={<DashboardRoute />} />
          <Route path={ROUTES.QUICK_SETUP} element={<QuickSetupPage />} />
          <Route path={ROUTES.ORDERS} element={<PageGuard path={ROUTES.ORDERS}><OrdersPage /></PageGuard>} />
          <Route path={ROUTES.KDS} element={<PageGuard path={ROUTES.KDS}><KdsPage /></PageGuard>} />
          <Route path={ROUTES.TV_DISPLAY} element={TV_BOARD_ENABLED ? <PageGuard path={ROUTES.TV_DISPLAY}><TvDisplayPage /></PageGuard> : <Navigate to={ROUTES.DASHBOARD} replace />} />
          <Route path={ROUTES.ANALYTICS} element={<PageGuard path={ROUTES.ANALYTICS}><AnalyticsPage /></PageGuard>} />
          <Route path={ROUTES.RESTAURANTS} element={<PageGuard path={ROUTES.RESTAURANTS}><RestaurantsPage /></PageGuard>} />
          <Route path={ROUTES.RESTAURANT_THEME} element={<StorefrontThemePage />} />
          <Route path={ROUTES.BRANCHES} element={<PageGuard path={ROUTES.BRANCHES}><BranchesPage /></PageGuard>} />
          <Route path={ROUTES.MENU} element={<PageGuard path={ROUTES.MENU}><MenuPage /></PageGuard>} />
          <Route path={ROUTES.STAFF} element={<PageGuard path={ROUTES.STAFF}><StaffPage /></PageGuard>} />
          <Route path={ROUTES.PAYMENTS} element={<PageGuard path={ROUTES.PAYMENTS}><PaymentSettingsPage /></PageGuard>} />
          <Route path={ROUTES.BILLING} element={<PageGuard path={ROUTES.BILLING}><BillingPage /></PageGuard>} />
          <Route path="/billing/:tab" element={<PageGuard path={ROUTES.BILLING}><BillingPage /></PageGuard>} />
          <Route path={ROUTES.HELP} element={<OwnerHelpPage />} />
          <Route path={ROUTES.PROFILE} element={<ProfilePage />} />
          {/* Settings removed - redirect to dashboard if visited */}
          <Route path="/settings" element={<Navigate to={ROUTES.DASHBOARD} replace />} />
          <Route path="/settings/*" element={<Navigate to={ROUTES.DASHBOARD} replace />} />
        </Route>

        {/* Fallback: If logged in -> 404 Oops Page; If not logged in -> redirect to /login */}
        <Route path="*" element={<FallbackRoute />} />
      </Routes>
    </BrowserRouter>
  );
};
