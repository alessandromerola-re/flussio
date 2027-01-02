import { CapabilityRoute } from './modules/ModuleNotice.jsx';
import { allowsFinance, allowsRentals, companyHome } from './modules/capabilities.js';
import { lazy } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { rentalHome, rentalPaths } from './utils/rentalPaths.js';

import LoginPage from './pages/LoginPage.jsx';
import { can, isRecurringEnabled } from './utils/permissions.js';

function RentalsRedirect() {
  const {search,hash}=useLocation();
  return <Navigate to={{pathname:rentalHome,search,hash}} replace />;
}

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const MovementsPage = lazy(() => import('./pages/MovementsPage.jsx'));
const RentalsPage = lazy(() => import('./pages/RentalsPage.jsx'));
const RegistryPage = lazy(() => import('./pages/RegistryPage.jsx'));
const PropertyDetailPage = lazy(() => import('./pages/PropertyDetailPage.jsx'));
const JobDetailPage = lazy(() => import('./pages/JobDetailPage.jsx'));
const RecurringTemplatesPage = lazy(() => import('./pages/RecurringTemplatesPage.jsx'));
const UsersAdminPage = lazy(() => import('./pages/UsersAdminPage.jsx'));
const ModulesPage = lazy(() => import('./pages/ModulesPage.jsx'));
const SettingsAdminPage = lazy(() => import('./pages/SettingsAdminPage.jsx'));
const AdvancedReportsPage = lazy(() => import('./pages/AdvancedReportsPage.jsx'));

const routes = ({ setTokenState, token, profile, moduleFeedback, onBrandingChanged, brandLogoUrl }) => {
  const scope = token && profile?.access_scope;
  const finance = allowsFinance(scope);
  const rentals = allowsRentals(scope);
  const home = finance || rentals ? companyHome(scope) : '/login';
  const redirect = <Navigate to={home} replace />;

  // Only mount authorized pages. A bookmark, browser history entry or former
  // company route always falls back to the current membership's own home.
  return [
    { path: '/login', element: token ? redirect :
      <LoginPage onLogin={setTokenState} brandLogoUrl={brandLogoUrl} /> },
    ...(finance ? [
      { path: '/dashboard', element: <DashboardPage /> },
      { path: '/movements', element: <MovementsPage /> },
      { path: '/registry', element: <RegistryPage /> },
      { path: '/registry/properties/:id', element: <CapabilityRoute capability="properties"><PropertyDetailPage /></CapabilityRoute> },
      { path: '/jobs/:id', element: <CapabilityRoute capability="jobs"><JobDetailPage /></CapabilityRoute> },
      { path: '/recurring', element: isRecurringEnabled() ? <RecurringTemplatesPage /> : redirect },
      { path: '/reports/advanced', element: <AdvancedReportsPage /> },
    ] : []),
    ...(rentals ? [
      ...['/immobiliare/locazioni', '/real-estate'].map(path => ({ path, element: <RentalsRedirect /> })),
      ...[rentalHome, ...Object.values(rentalPaths)].map(path => ({
        path,
        element: <CapabilityRoute capability="properties"><RentalsPage brandLogoUrl={brandLogoUrl} /></CapabilityRoute>,
      })),
    ] : []),
    ...(scope === 'all' && can('manage_users', null, profile.role) ? [
      { path: '/users', element: <UsersAdminPage /> },
      { path: '/modules', element: <ModulesPage moduleFeedback={moduleFeedback} /> },
      { path: '/settings', element: <SettingsAdminPage onBrandingChanged={onBrandingChanged} /> },
    ] : []),
    { path: '/roadmap', element: redirect },
    { path: '/', element: redirect },
    { path: '*', element: redirect },
  ];
};

export default routes;
