import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { EstimateNote, useSaved, VehicleCard, VehicleGridSkeleton } from '../../components/VehicleCard';
import { VisitUs } from '../../components/VisitUs';
import { ButtonLink, Empty, ErrorState } from '../../components/ui';
import { api } from '../../lib/api';
import { telHref, useBusiness } from '../../lib/business';
import { km, money } from '../../lib/format';
import { useLang } from '../../lib/i18n';
import type { Paged, Vehicle } from '../../lib/types';

export function Discover() {
  const navigate = useNavigate();
  const { t } = useLang();
  const biz = useBusiness();
  const [q, setQ] = useState('');
  const saved = useSaved();
  const latest = useQuery({ queryKey: ['vehicles', 'latest'], queryFn: () => api.get<Paged<Vehicle>>('/vehicles?pageSize=7&sort=newest') });
  const cars = latest.data?.items ?? [];
  const hero = cars[0];
  // The hero already shows the newest car on desktop, so skip it in the list below once there are enough others.
  const skipHero = cars.length > 3;
  const askHref = biz.messengerUrl || telHref(biz.supportPhone);

  const search = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/inventory${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  };

  const services: { key: 'buy' | 'sell' | 'trade' | 'consign' | 'financing'; icon: ReactNode; to?: string; href?: string }[] = [
    { key: 'buy', icon: <Icon.Car />, to: '/inventory' },
    { key: 'sell', icon: <Icon.Tag />, to: '/trade-in' },
    { key: 'trade', icon: <Icon.Swap />, to: '/trade-in' },
    { key: 'consign', icon: <Icon.Garage />, href: askHref },
    { key: 'financing', icon: <Icon.File />, to: '/how-it-works' },
  ];

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="stack" style={{ gap: 24 }}>
            <span className="eyebrow hide-mobile">{t('home.badge')}</span>
            <h1 className="display">
              {t('home.title1')}<br />
              <span className="chrome-text">{t('home.title2')}</span>
            </h1>
            <p className="lead">{t('home.lead')}</p>
            <div className="stack-sm" style={{ gap: 12 }}>
              <form className="search-bar" role="search" onSubmit={search}>
                <Icon.Search size={20} aria-hidden />
                <label htmlFor="hero-search" className="sr-only">{t('home.searchPlaceholder')}</label>
                <input id="hero-search" placeholder={t('home.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} />
                <button className="btn btn-primary" type="submit">{t('home.search')}</button>
              </form>
              <nav className="row wrap" style={{ gap: 8 }} aria-label={t('home.budget')}>
                <span className="small silver hide-mobile">{t('home.budget')}</span>
                <Link className="chip" to="/inventory?maxPrice=500000">{t('home.budget1')}</Link>
                <Link className="chip" to="/inventory?minPrice=500000&maxPrice=1000000">{t('home.budget2')}</Link>
                <Link className="chip" to="/inventory?minPrice=1000000">{t('home.budget3')}</Link>
              </nav>
            </div>
            <div className="row small silver wrap" style={{ gap: '8px 24px' }}>
              <span className="row" style={{ gap: 6 }}><Icon.Clock size={16} /> {biz.hours}</span>
              <span className="row" style={{ gap: 6 }}><Icon.MapPin size={16} /> Timog Ave, QC</span>
              <span className="row" style={{ gap: 6 }}><Icon.Check size={16} /> {t('home.parking')}</span>
            </div>
          </div>
          {hero ? (
            <Link to={`/cars/${hero.stockId}`} className="hero-car hide-mobile">
              <img src={hero.photos[0] ?? '/f2a-logo.png'} alt="" />
              <span className="cap">
                <span>
                  <span className="price" style={{ display: 'block' }}>{money(hero.priceCents)}</span>
                  <span className="small silver">{hero.title} · {km(hero.mileage)}</span>
                </span>
                <span className="arrow-link">{t('home.exploreCar')} <Icon.ArrowRight size={16} /></span>
              </span>
            </Link>
          ) : latest.isLoading ? (
            <div className="hero-photo skeleton hide-mobile" />
          ) : (
            <div className="hero-photo hide-mobile" style={{ display: 'grid', placeItems: 'center', background: 'var(--panel)' }}>
              <img src="/f2a-logo.png" alt="F2A Quality Cars" style={{ width: '40%', height: 'auto', objectFit: 'contain' }} />
            </div>
          )}
        </div>
      </section>

      <section className="section" style={{ paddingTop: 16 }}>
        <div className="container stack" style={{ gap: 24 }}>
          <div className="row-between" style={{ alignItems: 'flex-end' }}>
            <div>
              <h2 className="h1">{t('home.justArrived')}</h2>
              <p className="silver">{t('home.justArrivedSub')}</p>
            </div>
            <Link to="/inventory" className="arrow-link hide-mobile">{t('home.viewAll')} <Icon.ArrowRight size={16} /></Link>
          </div>
          {latest.isLoading ? <VehicleGridSkeleton /> : latest.isError ? <ErrorState error={latest.error} retry={latest.refetch} /> : cars.length === 0 ? (
            <Empty icon={<Icon.Car />} title={t('home.noCars')}>{t('home.noCarsSub')}</Empty>
          ) : (
            <>
              <div className="cars">
                {cars.map((v, i) => (
                  <VehicleCard key={v.id} v={v} saved={saved} featured={i === 0} className={i === 0 && skipHero ? 'hide-desktop' : i > 4 ? 'hide-mobile' : ''} />
                ))}
              </div>
              <ButtonLink to="/inventory" variant="secondary" block className="hide-desktop">{t('home.viewAll')}</ButtonLink>
              <EstimateNote cars={cars} />
            </>
          )}
        </div>
      </section>

      <section style={{ background: 'var(--panel)', padding: '40px 0' }}>
        <div className="container stack" style={{ gap: 24 }}>
          <h2 className="h2">{t('home.servicesTitle')}</h2>
          <div className="services">
            {services.map((s) => {
              const inner = (
                <>
                  <span className="icon">{s.icon}</span>
                  <strong>{t(`svc.${s.key}`)}</strong>
                  <Icon.ArrowRight size={18} className="go" />
                  <span className="small silver">{t(`svc.${s.key}Desc`)}</span>
                </>
              );
              return s.to ? (
                <Link key={s.key} to={s.to} className="service">{inner}</Link>
              ) : (
                <a key={s.key} href={s.href} target={s.href?.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="service" aria-label={`${t(`svc.${s.key}`)}: ${t('home.consignCta')}`}>{inner}</a>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <VisitUs heading={t('home.visitTitle')} />
        </div>
      </section>
    </>
  );
}
