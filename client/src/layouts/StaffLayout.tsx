import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { Icon } from '../components/icons';
import { Logo } from '../components/ui';
import { api } from '../lib/api';
import { dateTime } from '../lib/format';
import type { Permission } from '../lib/types';

const NAV: { to: string; label: string; icon: keyof typeof Icon; permission?: Permission; end?: boolean }[] = [
  { to: '/staff', label: 'Overview', icon: 'Grid', end: true },
  { to: '/staff/inventory', label: 'Inventory', icon: 'Car', permission: 'inventory.view' },
  { to: '/staff/inquiries', label: 'Inquiries', icon: 'Mail', permission: 'inquiries.view' },
  { to: '/staff/applications', label: 'Applications', icon: 'File', permission: 'applications.view' },
  { to: '/staff/trade-ins', label: 'Trade-ins', icon: 'Swap', permission: 'tradeins.view' },
  { to: '/staff/users', label: 'Users & access', icon: 'Users', permission: 'staff.manage' },
  { to: '/staff/reports', label: 'Reports', icon: 'Chart', permission: 'reports.view' },
  { to: '/staff/audit', label: 'Audit history', icon: 'History', permission: 'audit.read' },
];

const TITLES: [RegExp, string][] = [
  [/^\/staff\/inventory\/new/, 'Vehicle editor'],
  [/^\/staff\/inventory\/.+/, 'Vehicle editor'],
  [/^\/staff\/inventory/, 'Inventory management'],
  [/^\/staff\/inquiries/, 'Customer inquiries'],
  [/^\/staff\/applications\/.+/, 'Application review'],
  [/^\/staff\/applications/, 'Purchase applications'],
  [/^\/staff\/trade-ins\/.+/, 'Appraisal decisions'],
  [/^\/staff\/trade-ins/, 'Trade-in approval'],
  [/^\/staff\/users/, 'User administration'],
  [/^\/staff\/reports/, 'Reports & analytics'],
  [/^\/staff\/audit/, 'Audit history'],
  [/^\/staff\/settings/, 'Workspace settings'],
  [/^\/staff/, 'Overview'],
];

export default function StaffLayout() {
  const { user, can, signOut, verifiedAt } = useAuth();
  const loc = useLocation();
  const navigate = useNavigate();
  const title = TITLES.find(([re]) => re.test(loc.pathname))?.[1] ?? '';

  const trade = useQuery({
    queryKey: ['staff', 'trade-ins', 'count'],
    queryFn: () => api.get<{ counts: { review: number } }>('/staff/trade-ins?pageSize=1'),
    enabled: can('tradeins.view'),
    refetchInterval: 60_000,
  });
  const session = useQuery({ queryKey: ['staff', 'session'], queryFn: () => api.get<{ verifiedAt: string }>('/staff/session') });

  useEffect(() => {
    document.title = `${title} · F2A Staff`;
    return () => {
      document.title = 'F2A Quality Cars';
    };
  }, [title]);

  if (!user) return null;
  const verified = session.data?.verifiedAt ?? verifiedAt;

  return (
    <>
      <div className="ws-narrow-block">
        <div className="card stack" style={{ maxWidth: 420 }}>
          <Logo />
          <h1 className="h2">Staff tools need a wider screen.</h1>
          <p className="silver">Open the workspace on a desktop-width window (1024 px or more) to keep dense data readable and actions deliberate.</p>
        </div>
      </div>
      <div className="ws">
        <header className="ws-top">
          <Link to="/staff" aria-label="Staff overview"><Logo /></Link>
          <span className="crumb"><strong>STAFF WORKSPACE</strong> / {title}</span>
          <span style={{ marginLeft: 'auto' }} className="badge plain"><Icon.Shield size={14} /> MFA verified</span>
          <div className="stack-sm" style={{ gap: 0, textAlign: 'right' }}>
            <strong className="small">{user.firstName} {user.lastName}</strong>
            <span className="xs muted">{user.roleLabel}</span>
          </div>
        </header>
        <aside className="ws-side" aria-label="Workspace">
          <span className="tag"><Icon.Shield size={14} /> STAFF ONLY</span>
          {NAV.filter((n) => !n.permission || can(n.permission)).map((n) => {
            const I = Icon[n.icon];
            return (
              <NavLink key={n.to} to={n.to} end={n.end}>
                <I size={18} /> {n.label}
                {n.to === '/staff/trade-ins' && Boolean(trade.data?.counts.review) && <span className="count">{trade.data?.counts.review}</span>}
              </NavLink>
            );
          })}
          <div className="foot">
            {can('settings.manage') && (
              <NavLink to="/staff/settings" style={{ marginLeft: -12 }}><Icon.Settings size={18} /> Settings</NavLink>
            )}
            <span>Signed in securely<br />Last verified {dateTime(verified).toLowerCase()}</span>
            <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={async () => { await signOut(); navigate('/sign-in'); }}>
              Sign out →
            </button>
          </div>
        </aside>
        <main className="ws-main" id="main">
          <Outlet />
        </main>
      </div>
    </>
  );
}
