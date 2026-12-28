import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { Icon } from '../components/icons';
import { ButtonLink, Logo } from '../components/ui';
import { api } from '../lib/api';
import { telHref, useBusiness } from '../lib/business';
import { useCompare } from '../lib/compare';
import { LangSwitch, useLang } from '../lib/i18n';

export function PortalLayout() {
  const { user } = useAuth();
  const { t } = useLang();
  const biz = useBusiness();
  const [menuOpen, setMenuOpen] = useState(false);
  const loc = useLocation();
  const compare = useCompare();
  const isCustomer = user && !user.isStaff;
  // The car page has its own bar at the bottom on phones, with the price and the buy button.
  const hasBuyBar = /^\/cars\/[^/]+\/?$/.test(loc.pathname);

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
            <NavLink to="/inventory">{t('nav.inventory')}</NavLink>
            <NavLink to="/trade-in">{t('nav.tradeIns')}</NavLink>
            <NavLink to="/about">{t('nav.about')}</NavLink>
            <NavLink to="/location">{t('nav.location')}</NavLink>
          </nav>
          <div className="header-actions">
            <span className="hide-mobile"><LangSwitch /></span>
            <Link to="/saved" className="row small hide-mobile" style={{ color: 'var(--silver)' }}>
              <Icon.Heart size={16} /> {t('nav.saved')}
            </Link>
            {isCustomer && (
              <Link to="/notifications" className="icon-btn" aria-label={`Notifications${notifications.data?.unread ? `, ${notifications.data.unread} unread` : ''}`}>
                <Icon.Bell />
                {Boolean(notifications.data?.unread) && <span className="dot" />}
              </Link>
            )}
            {user?.isStaff ? (
              <ButtonLink to="/staff" size="sm">{t('nav.staff')}</ButtonLink>
            ) : user ? (
              <ButtonLink to="/garage" size="sm" variant="secondary" className="hide-mobile">{t('nav.garage')}</ButtonLink>
            ) : (
              <ButtonLink to="/sign-in" size="sm" variant="secondary">{t('nav.signIn')}</ButtonLink>
            )}
            <button className="icon-btn hide-desktop" aria-expanded={menuOpen} aria-label={t('nav.menu')} onClick={() => setMenuOpen((o) => !o)}>
              {menuOpen ? <Icon.X /> : <Icon.Menu />}
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <nav className="mobile-menu hide-desktop" aria-label={t('nav.menu')}>
          <div style={{ paddingBottom: 12 }}><LangSwitch /></div>
          <Link to="/inventory">{t('nav.inventory')}</Link>
          <Link to="/trade-in">{t('nav.tradeInYourCar')}</Link>
          <Link to="/about">{t('nav.about')}</Link>
          <Link to="/location">{t('nav.location')}</Link>
          <Link to="/how-it-works">{t('nav.howItWorks')}</Link>
          <Link to="/compare">{t('nav.compare')}</Link>
          <Link to="/help">{t('nav.help')}</Link>
          {isCustomer && <Link to="/account">{t('nav.account')}</Link>}
          {!user && <Link to="/create-account">{t('nav.createAccount')}</Link>}
        </nav>
      )}

      <main id="main" className="portal-main">
        <Outlet />
      </main>

      {compare.ids.length > 0 && !loc.pathname.startsWith('/compare') && (
        <div className={`compare-tray ${hasBuyBar ? 'above-buy-bar' : ''}`} role="region" aria-label={t('nav.compare')}>
          <span>{compare.ids.length} / 3</span>
          <button className="link small" style={{ color: 'var(--carbon)' }} onClick={compare.clear}>Clear</button>
          <ButtonLink to="/compare" size="sm">{t('nav.compare')}</ButtonLink>
        </div>
      )}

      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="stack-sm">
            <Logo />
            <p className="small silver">{t('footer.tagline')}</p>
            {biz.facebookUrl && (
              <a className="row small" href={biz.facebookUrl} target="_blank" rel="noreferrer" style={{ gap: 8 }}>
                <Icon.Facebook size={18} /> {t('footer.follow')}
              </a>
            )}
          </div>
          <div className="stack-sm">
            <strong className="small" style={{ color: 'var(--chrome)' }}>{t('footer.visit')}</strong>
            <span className="small">{biz.address}</span>
            <span className="small">{biz.hours} · {t('loc.parking')}</span>
            <Link to="/location" className="link small">{t('home.getDirections')}</Link>
          </div>
          <div className="stack-sm">
            <strong className="small" style={{ color: 'var(--chrome)' }}>{t('footer.contact')}</strong>
            <a className="small" href={telHref(biz.supportPhone)}>{biz.supportPhone}</a>
            <a className="small" href={`mailto:${biz.supportEmail}`} style={{ wordBreak: 'break-all' }}>{biz.supportEmail}</a>
            {biz.messengerUrl && <a className="small" href={biz.messengerUrl} target="_blank" rel="noreferrer">Messenger</a>}
          </div>
          <div className="stack-sm">
            <Link to="/about" className="small">{t('nav.about')}</Link>
            <Link to="/how-it-works" className="small">{t('nav.howItWorks')}</Link>
            <Link to="/help" className="small">{t('footer.help')}</Link>
            <Link to="/help#privacy" className="small">{t('footer.privacy')}</Link>
            <Link to="/help#terms" className="small">{t('footer.terms')}</Link>
          </div>
        </div>
        <div className="container xs muted" style={{ paddingTop: 16 }}>© {new Date().getFullYear()} {biz.businessName}</div>
      </footer>

      {!hasBuyBar && <nav className="tabbar" aria-label="Quick">
        <NavLink to="/" end><Icon.Compass /> {t('tab.explore')}</NavLink>
        <NavLink to="/saved"><Icon.Heart /> {t('tab.saved')}</NavLink>
        <NavLink to="/trade-in"><Icon.Swap /> {t('tab.tradeIn')}</NavLink>
        <NavLink to="/garage"><Icon.Garage /> {t('tab.garage')}</NavLink>
      </nav>}
    </>
  );
}
