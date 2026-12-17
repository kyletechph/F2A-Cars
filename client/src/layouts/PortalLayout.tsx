import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { Icon } from '../components/icons';
import { ButtonLink, Logo } from '../components/ui';
import { api } from '../lib/api';
import { useCompare } from '../lib/compare';

export function PortalLayout() {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const loc = useLocation();
  const compare = useCompare();
  const isCustomer = user && !user.isStaff;

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<{ unread: number }>('/me/notifications'),
    enabled: Boolean(isCustomer),
    refetchInterval: 60_000,
  });

  return (
    <>
      <a href="#main" className="sr-only">Skip to content</a>
      <header className="site-header">
        <div className="container inner">
          <Link to="/" aria-label="F2A Quality Cars home"><Logo /></Link>
          <nav className="site-nav" aria-label="Main">
            <NavLink to="/inventory">Inventory</NavLink>
            <NavLink to="/trade-in">Trade-ins</NavLink>
            <NavLink to="/how-it-works">How it works</NavLink>
          </nav>
          <div className="header-actions">
            <Link to="/saved" className="row small hide-mobile" style={{ color: 'var(--silver)' }}>
              <Icon.Heart size={16} /> Saved cars
            </Link>
            {isCustomer && (
              <Link to="/notifications" className="icon-btn" aria-label={`Notifications${notifications.data?.unread ? `, ${notifications.data.unread} unread` : ''}`}>
                <Icon.Bell />
                {Boolean(notifications.data?.unread) && <span className="dot" />}
              </Link>
            )}
            {user?.isStaff ? (
              <ButtonLink to="/staff" size="sm">Staff workspace</ButtonLink>
            ) : user ? (
              <ButtonLink to="/garage" size="sm" className="hide-mobile">My Garage</ButtonLink>
            ) : (
              <ButtonLink to="/sign-in" size="sm" variant="secondary">Sign in</ButtonLink>
            )}
            <button className="icon-btn hide-desktop" aria-expanded={menuOpen} aria-label="Menu" onClick={() => setMenuOpen((o) => !o)}>
              {menuOpen ? <Icon.X /> : <Icon.Menu />}
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <nav className="mobile-menu hide-desktop" aria-label="Menu">
          <Link to="/inventory">Inventory</Link>
          <Link to="/trade-in">Trade in your car</Link>
          <Link to="/how-it-works">How it works</Link>
          <Link to="/compare">Compare</Link>
          <Link to="/help">Help & support</Link>
          {isCustomer && <Link to="/account">Account settings</Link>}
          {!user && <Link to="/create-account">Create account</Link>}
        </nav>
      )}

      <main id="main" className="portal-main">
        <Outlet />
      </main>

      {compare.ids.length > 0 && !loc.pathname.startsWith('/compare') && (
        <div className="compare-tray" role="region" aria-label="Compare">
          <span>{compare.ids.length} of 3 selected</span>
          <button className="link small" style={{ color: 'var(--carbon)' }} onClick={compare.clear}>Clear</button>
          <ButtonLink to="/compare" size="sm">Compare</ButtonLink>
        </div>
      )}

      <footer className="site-footer">
        <div className="container inner">
          <span><strong style={{ color: 'var(--chrome)' }}>F2A Quality Cars</strong> · Every next chapter starts here.</span>
          <nav aria-label="Footer">
            <Link to="/help">Help center</Link>
            <Link to="/help#privacy">Privacy</Link>
            <Link to="/help#terms">Terms</Link>
            <span>© {new Date().getFullYear()} F2A Quality Cars</span>
          </nav>
        </div>
      </footer>

      <nav className="tabbar" aria-label="Quick">
        <NavLink to="/" end><Icon.Compass /> Explore</NavLink>
        <NavLink to="/saved"><Icon.Heart /> Saved</NavLink>
        <NavLink to="/trade-in"><Icon.Swap /> Trade-in</NavLink>
        <NavLink to="/garage"><Icon.Garage /> Garage</NavLink>
      </nav>
    </>
  );
}
