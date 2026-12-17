import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { useSaved, VehicleCard, VehicleGridSkeleton } from '../../components/VehicleCard';
import { Empty, ErrorState } from '../../components/ui';
import { api } from '../../lib/api';
import type { Paged, Vehicle } from '../../lib/types';

export function Discover() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const saved = useSaved();
  const featured = useQuery({ queryKey: ['vehicles', 'featured'], queryFn: () => api.get<Paged<Vehicle>>('/vehicles?pageSize=3&sort=newest') });
  const hero = featured.data?.items[0];

  const search = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/inventory${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  };

  return (
    <>
      <section className="hero carbon-texture">
        <div className="container hero-grid">
          <div className="stack-lg">
            <span className="badge" style={{ alignSelf: 'flex-start' }}>Quality. Performance. Trust.</span>
            <h1 className="display">
              Precision cars.<br />
              <span className="chrome-text">Exceptional drive.</span>
            </h1>
            <p className="lead">Find your next car. Get more from your current one.<br />Discover quality. Drive with confidence.</p>
            <form className="search-bar" role="search" onSubmit={search}>
              <Icon.Search size={18} aria-hidden />
              <label htmlFor="hero-search" className="sr-only">Make, model or keyword</label>
              <input id="hero-search" placeholder="Make, model or keyword" value={q} onChange={(e) => setQ(e.target.value)} />
              <button className="btn btn-primary" type="submit">Search</button>
            </form>
            <div className="row small silver wrap">
              <span className="row" style={{ gap: 6 }}><Icon.Check size={14} /> Inspected cars</span>
              <span className="row" style={{ gap: 6 }}><Icon.Check size={14} /> Fair trade-in offers</span>
            </div>
          </div>
          {hero ? (
            <div className="stack-sm">
              <Link to={`/cars/${hero.stockId}`} className="hero-photo"><img src={hero.photos[0]} alt={hero.title} /></Link>
              <div className="row-between small">
                <strong>{hero.title}</strong>
                <Link to={`/cars/${hero.stockId}`} className="arrow-link">Explore the car <Icon.ArrowUpRight size={14} /></Link>
              </div>
            </div>
          ) : featured.isLoading ? (
            <div className="hero-photo skeleton" />
          ) : (
            <div className="hero-photo" style={{ display: 'grid', placeItems: 'center', background: 'var(--panel)' }}>
              <img src="/f2a-logo.png" alt="F2A Quality Cars" style={{ width: '40%', height: 'auto', objectFit: 'contain' }} />
            </div>
          )}
        </div>
      </section>

      <section className="section">
        <div className="container stack-lg">
          <div className="row-between wrap">
            <div className="stack-sm">
              <h2 className="h1">Find your next chapter.</h2>
              <p className="silver">Quality-checked. Transparently priced. Ready for what’s next.</p>
            </div>
            <Link to="/inventory" className="arrow-link">View all inventory <Icon.ArrowRight size={16} /></Link>
          </div>
          {featured.isLoading ? <VehicleGridSkeleton /> : featured.isError ? <ErrorState error={featured.error} retry={featured.refetch} /> : featured.data!.items.length === 0 ? (
            <Empty icon={<Icon.Car />} title="New arrivals are on the way.">Check back soon, or message us and we’ll help you find the right car.</Empty>
          ) : (
            <div className="grid-3">{featured.data!.items.map((v) => <VehicleCard key={v.id} v={v} saved={saved} />)}</div>
          )}
        </div>
      </section>

      <section className="section" style={{ background: 'var(--panel)' }}>
        <div className="container stack-lg">
          <h2 className="h1">The road ahead, made simple.</h2>
          <div className="grid-3">
            {[
              ['01', 'Find your fit', 'Explore inspected cars with clear prices and real details.', '/inventory'],
              ['02', 'Unlock your car’s value', 'Trade your current car and put its value toward your next.', '/trade-in'],
              ['03', 'Move forward', 'Track paperwork, financing and delivery in My Garage.', '/garage'],
            ].map(([n, t, d, to]) => (
              <Link to={to} key={n} className="stack-sm">
                <span className="small" style={{ fontWeight: 700 }}>{n}</span>
                <h3 className="h2">{t}</h3>
                <p className="silver small">{d}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
