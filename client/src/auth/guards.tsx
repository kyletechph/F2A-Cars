import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loading } from '../components/ui';
import type { Permission } from '../lib/types';
import { homeFor, useAuth } from './AuthContext';
import { NoPermission, RestrictedWorkspace } from '../features/auth/AccessStates';


function useNextParam() {
  const loc = useLocation();
  return encodeURIComponent(loc.pathname + loc.search);
}

/** Customer portal pages that need an account. Staff are sent to their workspace. */
export function RequireCustomer() {
  const { user, loading } = useAuth();
  const next = useNextParam();
  if (loading) return <Loading />;
  if (!user) return <Navigate to={`/sign-in?next=${next}`} replace />;
  if (user.isStaff) return <Navigate to="/staff" replace />;
  return <Outlet />;
}

/**
 * Staff workspace gate. Customers see the 403 state with no staff content;
 * the server enforces the same rule on every API call.
 */
export function RequireStaff({ children }: { children: ReactNode }) {
  const { user, loading, stage } = useAuth();
  const next = useNextParam();
  if (loading) return <Loading />;
  if (!user) return <Navigate to={stage === 'mfa_pending' ? '/sign-in' : `/sign-in?next=${next}`} replace />;
  if (!user.isStaff) return <RestrictedWorkspace />;
  return <>{children}</>;
}

export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { can } = useAuth();
  if (!can(permission)) return <NoPermission />;
  return <>{children}</>;
}

/** Sign-in and create-account pages bounce signed-in users home. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (user) {
    const next = new URLSearchParams(loc.search).get('next');
    const safe = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
    // Never send a customer to a staff URL (or vice versa) just because ?next asked.
    const allowed = safe && (user.isStaff ? safe.startsWith('/staff') : !safe.startsWith('/staff'));
    return <Navigate to={allowed ? safe : homeFor(user)} replace />;
  }
  return <>{children}</>;
}
