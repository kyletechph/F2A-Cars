import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { useSaved, VehicleCard, VehicleGridSkeleton } from '../../components/VehicleCard';
import { VisitUs } from '../../components/VisitUs';
import { Empty, ErrorState } from '../../components/ui';
import { api } from '../../lib/api';
import { telHref, useBusiness } from '../../lib/business';
import { useLang } from '../../lib/i18n';
import type { Paged, Vehicle } from '../../lib/types';

export function Discover() {
  const navigate = useNavigate();
  const { t } = useLang();
  const biz = useBusiness();
  const [q, setQ] = useState('');
  const saved = useSaved();
  const latest = useQuery({ queryKey: ['vehicles', 'latest'], queryFn: () => api.get<Paged<Vehicle>>('/vehicles?pageSize=6&sort=newest') });
  const hero = latest.data?.items[0];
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
      <section className="hero carbon-texture">
        <div className="container hero-grid">
          <div className="stack-lg">
            <span className="badge" style={{ alignSelf: 'flex-start' }}>{t('home.badge')}</span>
            <h1 className="display">
              {t('home.title1')}<br />
              <span className="chrome-text">{t('home.title2')}</span>
            </h1>
            <p className="lead">{t('home.lead')}</p>
            <form className="search-bar" role="search" onSubmit={search}>
              <Icon.Search size={18} aria-hidden />
              <label htmlFor="hero-search" className="sr-only">{t('home.searchPlaceholder')}</label>
              <input id="hero-search" placeholder={t('home.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} />
              <button className="btn btn-primary" type="submit">{t('home.search')}</button>
            </form>
            <div className="row small silver wrap">
              <span className="row" style={{ gap: 6 }}><Icon.Clock size={14} /> {biz.hours}</span>
              <span className="row" style={{ gap: 6 }}><Icon.MapPin size={14} /> Timog Ave, QC</span>
              <span className="row" style={{ gap: 6 }}><Icon.Check size={14} /> {t('home.parking')}</span>
            </div>
          </div>
          {hero ? (
            <div className="stack-sm">
              <Link to={`/cars/${hero.stockId}`} className="hero-photo"><img src={hero.photos[0] ?? '/f2a-logo.png'} alt={hero.title} /></Link>
              <div className="row-between small">
                <strong>{hero.title}</strong>
                <Link to={`/cars/${hero.stockId}`} className="arrow-link">{t('home.exploreCar')} <Icon.ArrowUpRight size={14} /></Link>
              </div>
            </div>
          ) : latest.isLoading ? (
            <div className="hero-photo skeleton" />
          ) : (
            <div className="hero-photo" style={{ display: 'grid', placeItems: 'center', background: 'var(--panel)' }}>
              <img src="/f2a-logo.png" alt="F2A Quality Cars" style={{ width: '40%', height: 'auto', objectFit: 'contain' }} />
            </div>
          )}
        </div>
      </section>

      <section className="section" style={{ paddingTop: 32 }}>
        <div className="container stack">
          <h2 className="h2">{t('home.servicesTitle')}</h2>
          <div className="services">
            {services.map((s) => {
              const inner = (
                <>
                  <span className="icon">{s.icon}</span>
                  <strong>{t(`svc.${s.key}`)}</strong>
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

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container stack-lg">
          <div className="row-between wrap">
            <div className="stack-sm">
              <h2 className="h1">{t('home.justArrived')}</h2>
              <p className="silver">{t('home.justArrivedSub')}</p>
            </div>
            <Link to="/inventory" className="arrow-link">{t('home.viewAll')} <Icon.ArrowRight size={16} /></Link>
          </div>
          {latest.isLoading ? <VehicleGridSkeleton /> : latest.isError ? <ErrorState error={latest.error} retry={latest.refetch} /> : latest.data!.items.length === 0 ? (
            <Empty icon={<Icon.Car />} title={t('home.noCars')}>{t('home.noCarsSub')}</Empty>
          ) : (
            <div className="grid-3">{latest.data!.items.map((v) => <VehicleCard key={v.id} v={v} saved={saved} />)}</div>
          )}
        </div>
      </section>

      <section className="section" style={{ background: 'var(--panel)' }}>
        <div className="container stack">
          <h2 className="h1">{t('home.budgetTitle')}</h2>
          <div className="budgets">
            {[
              ['home.budget1', '/inventory?maxPrice=500000'],
              ['home.budget2', '/inventory?minPrice=500000&maxPrice=1000000'],
              ['home.budget3', '/inventory?minPrice=1000000'],
            ].map(([label, to]) => (
              <Link key={label} to={to} className="budget" style={{ background: 'var(--carbon)' }}>
                <strong>{t(label as 'home.budget1')}</strong>
                <span className="arrow-link small">{t('home.budgetCta')} <Icon.ArrowRight size={14} /></span>
              </Link>
            ))}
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
