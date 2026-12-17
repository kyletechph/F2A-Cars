import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { ButtonLink, Empty, ErrorState, Loading, StatusBadge } from '../../components/ui';
import { api } from '../../lib/api';
import { dateTime, miles, money } from '../../lib/format';
import type { Application } from '../../lib/types';

interface GarageData {
  purchases: Application[];
  tradeIns: Application[];
  savedCount: number;
  unreadNotifications: number;
  nextSteps: { reference: string; label: string; href: string }[];
}

export function Garage() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['garage'], queryFn: () => api.get<GarageData>('/me/garage') });

  if (q.isLoading) return <Loading />;
  if (q.isError) return <div className="container section"><ErrorState error={q.error} retry={q.refetch} /></div>;
  const g = q.data!;
  const empty = !g.purchases.length && !g.tradeIns.length;

  return (
    <div className="container" style={{ paddingBottom: 48 }}>
      <div className="page-head">
        <span className="eyebrow">My Garage</span>
        <h1 className="h1">Welcome back, {user?.firstName}.</h1>
        <p className="silver">Everything you’re buying, trading and saving, in one place.</p>
      </div>

      {g.nextSteps.length > 0 && (
        <section className="card stack" style={{ borderColor: 'var(--red)', marginBottom: 24 }} aria-labelledby="next">
          <h2 id="next" className="h3">Your next step{g.nextSteps.length > 1 ? 's' : ''}</h2>
          {g.nextSteps.map((s) => (
            <Link key={s.reference + s.label} to={s.href} className="row-between">
              <span><strong>{s.label}</strong> <span className="muted small">· {s.reference}</span></span>
              <Icon.ArrowRight size={18} />
            </Link>
          ))}
        </section>
      )}

      {empty ? (
        <Empty icon={<Icon.Garage />} title="Your garage is ready for its first car." action={<div className="row wrap" style={{ justifyContent: 'center' }}><ButtonLink to="/inventory">Find your fit</ButtonLink><ButtonLink to="/trade-in" variant="secondary">Value my car</ButtonLink></div>}>
          Start a purchase or a trade-in and you’ll track every step here.
        </Empty>
      ) : (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <section className="stack" aria-labelledby="purchases">
            <h2 id="purchases" className="h2">Purchases</h2>
            {g.purchases.length === 0 && <p className="silver small">No purchases yet. <Link to="/inventory" className="link">Browse inventory</Link></p>}
            {g.purchases.map((a) => (
              <Link key={a.id} to={a.status === 'draft' ? `/garage/applications/${a.reference}/finance` : `/garage/applications/${a.reference}`} className="vcard" style={{ flexDirection: 'row' }}>
                {a.vehicle && <img src={a.vehicle.photos[0]} alt="" style={{ width: 132, objectFit: 'cover' }} />}
                <div className="body" style={{ padding: 16 }}>
                  <div className="row-between"><span className="xs muted mono">{a.reference}</span><StatusBadge status={a.stage} label={a.stageLabel} /></div>
                  <strong>{a.vehicle?.title}</strong>
                  <span className="small silver">{money(a.vehicle?.priceCents)} · {a.paymentMethod === 'finance' ? 'Financing' : 'Pay in full'}</span>
                  <span className="xs muted">Updated {dateTime(a.updatedAt)}</span>
                </div>
              </Link>
            ))}
          </section>
          <section className="stack" aria-labelledby="tradeins">
            <h2 id="tradeins" className="h2">Trade-ins</h2>
            {g.tradeIns.length === 0 && <p className="silver small">Curious what your car is worth? <Link to="/trade-in" className="link">Get an offer</Link></p>}
            {g.tradeIns.map((t) => {
              const v = t.details.vehicle ?? {};
              return (
                <Link key={t.id} to={t.status === 'draft' ? `/trade-in?ref=${t.reference}` : `/garage/trade-ins/${t.reference}`} className="card card-tight stack-sm">
                  <div className="row-between"><span className="xs muted mono">{t.reference}</span><StatusBadge status={t.stage} label={t.stageLabel} /></div>
                  <strong>{[v.year, v.make, v.model, v.trim].filter(Boolean).join(' ')}</strong>
                  <span className="small silver">{miles(v.mileage)}{t.offerCents ? ` · Offer ${money(t.offerCents)}` : ''}</span>
                </Link>
              );
            })}
          </section>
        </div>
      )}

      <div className="grid-3" style={{ marginTop: 32 }}>
        <Link to="/saved" className="card card-tight row"><Icon.Heart /> <span className="grow">Saved cars</span><strong>{g.savedCount}</strong></Link>
        <Link to="/notifications" className="card card-tight row"><Icon.Bell /> <span className="grow">Notifications</span><strong>{g.unreadNotifications ? `${g.unreadNotifications} new` : 'All read'}</strong></Link>
        <Link to="/account" className="card card-tight row"><Icon.Settings /> <span className="grow">Account & security</span><Icon.ArrowRight size={16} /></Link>
      </div>
    </div>
  );
}
