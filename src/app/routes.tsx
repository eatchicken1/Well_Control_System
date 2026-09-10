import { createBrowserRouter } from 'react-router';
import { ProtectedRoute } from './components/ProtectedRoute';
import Login from './pages/Login';
import WellborePreview from './pages/WellborePreview';
import RouteError from './pages/RouteError';
import PrecisionWorkspace from './PrecisionWorkspace';

export const router = createBrowserRouter([
  { path: '/login', Component: Login, ErrorBoundary: RouteError },
  { path: '/wellbore-preview', Component: WellborePreview, ErrorBoundary: RouteError },
  {
    Component: ProtectedRoute,
    ErrorBoundary: RouteError,
    children: [
      { path: '*', Component: PrecisionWorkspace },
    ],
  },
]);
