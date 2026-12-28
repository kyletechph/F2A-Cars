import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { ButtonLink, Empty, ErrorState, Loading, StatusBadge, Steps } from '../../components/ui';
import { ContactButtons } from '../../components/VisitUs';
import { MILESTONES, milestoneIndex } from '../purchase/shared';
import { api } from '../../lib/api';
import { dateTime, km, money } from '../../lib/format';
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
    <div className="container page" style={{ paddingTop: 32 }}>
      <div className="page-title">
        <h1 className="h1">Welcome back, {user?.firstName}.</h1>
        <p>Everything you’re buying, trading and saving, in one place.</p>
      </div>

      {g.nextSteps.length > 0 && (
        <section className="card stack" style={{ borderColor: 'var(--red)' }} aria-labelledby="next">
          <h2 id="next" className="h3">Your next step{g.nextSteps.length > 1 ? 's' : ''}</h2>
          <div className="rows">
            {g.nextSteps.map((s) => (
              <Link key={s.reference + s.label} to={s.href}>
                <span><strong>{s.label}</strong> <span className="muted small">· {s.reference}</span></span>
                <Icon.ArrowRight size={18} />
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="split">
        <div className="split-main">
          {empty ? (
            <Empty icon={<Icon.Garage />} title="Your garage is ready for its first car." action={<div className="row wrap" style={{ justifyContent: 'center' }}><ButtonLink to="/inventory">Find your fit</ButtonLink><ButtonLink to="/trade-in" variant="secondary">Value my car</ButtonLink></div>}>
              Start a purchase or a trade-in and you’ll track every step here.
            </Empty>
          ) : (
            <>
              <h2 className="h2">Purchases</h2>
              {g.purchases.length === 0 && <p className="silver">No purchases yet. <Link to="/inventory" className="link">Browse inventory</Link></p>}
              {g.purchases.map((a) => {
                const draft = a.status === 'draft';
                return (
                  <article key={a.id} className="card stack" style={{ padding: 20, gap: 20 }}>
                    <div className="row" style={{ gap: 16 }}>
                      {a.vehicle && <img src={a.vehicle.photos[0] ?? '/f2a-logo.png'} alt="" className="garage-photo" />}
                      <div className="grow stack-sm" style={{ gap: 4, alignItems: 'flex-start' }}>
                        <StatusBadge status={a.stage} label={a.stageLabel} />
                        <h3 className="h3">{a.vehicle?.title}</h3>
                        <span className="small silver">{a.reference} · {money(a.vehicle?.priceCents)}</span>
                        <span className="xs muted">Updated {dateTime(a.updatedAt)}</span>
                      </div>
                    </div>
                    {!draft && a.status !== 'cancelled' && <Steps steps={MILESTONES} current={milestoneIndex(a.stage)} />}
                    <ButtonLink to={draft ? `/garage/applications/${a.reference}/finance` : `/garage/applications/${a.reference}`} variant="secondary" block>{draft ? 'Continue application' : 'View application'}</ButtonLink>
                  </article>
                );
              })}
              <h2 className="h2" style={{ marginTop: 8 }}>Trade-ins</h2>
              {g.tradeIns.length === 0 && <p className="silver">Curious what your car is worth? <Link to="/trade-in" className="link">Get an offer</Link></p>}
              {g.tradeIns.map((t) => {
                const v = t.details.vehicle ?? {};
                return (
                  <Link key={t.id} to={t.status === 'draft' ? `/trade-in?ref=${t.reference}` : `/garage/trade-ins/${t.reference}`} className="link-row">
                    <span className="grow stack-sm" style={{ gap: 4, alignItems: 'flex-start' }}>
                      <StatusBadge status={t.stage} label={t.stageLabel} />
                      <strong>{[v.year, v.make, v.model, v.trim].filter(Boolean).join(' ')}</strong>
                      <span className="small silver">{t.reference} · {km(v.mileage)}{t.offerCents ? ` · Offer ${money(t.offerCents)}` : ''}</span>
                    </span>
                    <Icon.ArrowRight size={20} />
                  </Link>
                );
              })}
            </>
          )}
        </div>
        <div className="split-side">
          <Link to="/notifications" className="link-row"><Icon.Bell size={22} /> <strong className="grow">Notifications</strong>{g.unreadNotifications ? <span className="badge danger dot">{g.unreadNotifications} new</span> : <span className="small muted">All read</span>}<Icon.ArrowRight size={18} /></Link>
          <Link to="/saved" className="link-row"><Icon.Heart size={22} /> <strong className="grow">Saved cars</strong><span className="silver">{g.savedCount}</span><Icon.ArrowRight size={18} /></Link>
          <Link to="/account" className="link-row"><Icon.Shield size={22} /> <strong className="grow">Account & security</strong><Icon.ArrowRight size={18} /></Link>
          <section className="card stack">
            <div><h2 className="h3">Need a hand?</h2><p className="small silver" style={{ marginTop: 4 }}>Our team can help with any step.</p></div>
            <ContactButtons />
          </section>
        </div>
      </div>
    </div>
  );
}
