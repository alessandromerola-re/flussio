import { CapabilityRoute } from './modules/ModuleNotice.jsx';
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

const routes = ({ setTokenState, token, moduleFeedback, onBrandingChanged, brandLogoUrl }) => [
  {
    path: '/login',
    element: token ? (
      <Navigate to="/dashboard" replace />
    ) : (
      <LoginPage onLogin={(newToken) => setTokenState(newToken)} brandLogoUrl={brandLogoUrl} />
    ),
  },
  {
    path: '/dashboard',
    element: token ? <DashboardPage /> : <Navigate to="/login" replace />,
  },
  {
    path: '/movements',
    element: token ? <MovementsPage /> : <Navigate to="/login" replace />,
  },
  ...['/immobiliare/locazioni','/real-estate'].map(path=>({path,element:<RentalsRedirect />})),
  ...[rentalHome,...Object.values(rentalPaths)].map(path=>({
    path,
    element: token ? <CapabilityRoute capability="properties"><RentalsPage brandLogoUrl={brandLogoUrl} /></CapabilityRoute> : <Navigate to="/login" replace />,
  })),
  {
    path: '/registry',
    element: token ? <RegistryPage /> : <Navigate to="/login" replace />,
  },
  {
    path: '/registry/properties/:id',
    element: token ? <CapabilityRoute capability="properties"><PropertyDetailPage /></CapabilityRoute> : <Navigate to="/login" replace />,
  },
  {
    path: '/jobs/:id',
    element: token ? <CapabilityRoute capability="jobs"><JobDetailPage /></CapabilityRoute> : <Navigate to="/login" replace />,
  },
  {
    path: '/recurring',
    element: token ? (isRecurringEnabled() ? <RecurringTemplatesPage /> : <Navigate to="/dashboard" replace />) : <Navigate to="/login" replace />,
  },

  {
    path: '/reports/advanced',
    element: token ? <AdvancedReportsPage /> : <Navigate to="/login" replace />,
  },
  {
    path: '/users',
    element: token ? (can('manage_users') ? <UsersAdminPage /> : <Navigate to="/dashboard" replace />) : <Navigate to="/login" replace />,
  },
  {
    path: '/roadmap',
    element: <Navigate to={token ? '/dashboard' : '/login'} replace />,
  },

  {
    path: '/modules',
    element: token ? (can('manage_users') ? <ModulesPage moduleFeedback={moduleFeedback} /> : <Navigate to="/dashboard" replace />) : <Navigate to="/login" replace />,
  },
  {
    path: '/settings',
    element: token ? (can('manage_users') ? <SettingsAdminPage onBrandingChanged={onBrandingChanged} /> : <Navigate to="/dashboard" replace />) : <Navigate to="/login" replace />,
  },
  {
    path: '/',
    element: token ? <Navigate to="/dashboard" replace /> : <Navigate to="/login" replace />,
  },
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
];

export default routes;
