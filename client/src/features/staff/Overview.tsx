import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { ButtonLink, ErrorState, Loading } from '../../components/ui';
import { api } from '../../lib/api';
import { ago, compactMoney, greeting } from '../../lib/format';
import { Stat, WsHead } from './shared';

interface OverviewData {
  stats: {
    vehicles: { total: number; live: number };
    sales: { this_month: number; last_month: number; gross_cents: number } | null;
    tradeIns: { to_review: number; aging: number } | null;
  };
  performance: { label: string; sales: number; trade_ins: number }[];
  queue: { kind: string; reference: string; customer: string; subject: string; at: string; href: string }[];
  activity: { action: string; resource: string | null; actor: string; at: string }[];
}

export function Overview() {
  const { user, can } = useAuth();
  const q = useQuery({ queryKey: ['staff', 'overview'], queryFn: () => api.get<OverviewData>('/staff/overview'), refetchInterval: 60_000, refetchOnWindowFocus: true });

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} retry={q.refetch} />;
  const d = q.data!;
  const max = Math.max(1, ...d.performance.flatMap((p) => [p.sales, p.trade_ins]));
  const delta = d.stats.sales && d.stats.sales.last_month ? Math.round(((d.stats.sales.this_month - d.stats.sales.last_month) / d.stats.sales.last_month) * 100) : null;

  return (
    <>
      <WsHead title={`${greeting()}, ${user!.firstName}.`} sub="Here’s what’s moving at F2A Quality Cars today." />
      <div className="grid-4" style={{ marginBottom: 16 }}>
        <Stat label="Vehicles in inventory" value={d.stats.vehicles.total} note={`${d.stats.vehicles.live} live listings`} />
        {d.stats.sales && <Stat label="Sales this month" value={d.stats.sales.this_month} note={delta === null ? 'First month on record' : `${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta)}% vs. last month`} />}
        {d.stats.tradeIns && <Stat label="Trade-ins to review" value={d.stats.tradeIns.to_review} note={`${d.stats.tradeIns.aging} waiting over a day`} />}
        {d.stats.sales && <Stat label="Gross sales volume" value={compactMoney(d.stats.sales.gross_cents)} note="Approved this month, at asking price" />}
      </div>

      <div className="ws-split">
        <div className="stack">
        <section className="card stack">
          <div className="row-between">
            <h2 className="h2">Performance at a glance</h2>
            <span className="small silver">Last 6 months</span>
          </div>
          <div className="legend"><span>Vehicle sales</span><span className="b">Trade-ins acquired</span></div>
          <div className="bars" role="img" aria-label={`Monthly sales and trade-ins: ${d.performance.map((p) => `${p.label} ${p.sales} sales, ${p.trade_ins} trade-ins`).join('; ')}`}>
            {d.performance.map((p) => (
              <div className="group" key={p.label}>
                <div className="pair">
                  <div className="bar a" style={{ height: `${(p.sales / max) * 100}%` }} title={`${p.sales} sales`} />
                  <div className="bar b" style={{ height: `${(p.trade_ins / max) * 100}%` }} title={`${p.trade_ins} trade-ins`} />
                </div>
                <span className="xs muted">{p.label}</span>
              </div>
            ))}
          </div>
        </section>
      <section className="card stack">
        <div className="row-between">
          <h2 className="h2">{can('audit.read') ? 'Recent activity' : 'Your recent activity'}</h2>
          {can('audit.read') && <Link to="/staff/audit" className="arrow-link small">View audit log <Icon.ArrowRight size={14} /></Link>}
        </div>
        {d.activity.length === 0 ? <p className="small silver">No recorded activity yet.</p> : (
          <table className="table">
            <tbody>
              {d.activity.map((a, i) => (
                <tr key={i}>
                  <td>{a.action}{a.resource ? ` · ${a.resource}` : ''}</td>
                  <td className="silver small">{a.actor}</td>
                  <td className="silver small" style={{ textAlign: 'right' }}>{new Date(a.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
        </div>

        <section className="card stack">
          <div className="row-between"><h2 className="h2">Next in your queue</h2><span className={`badge ${d.queue.length ? 'warn dot' : ''}`}>{d.queue.length} waiting</span></div>
          {d.queue.length === 0 ? <p className="silver small">Nothing waiting on you. Nice.</p> : d.queue.map((item) => (
            <Link key={item.reference} to={item.href} className="row-between" style={{ paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
              <div className="stack-sm" style={{ gap: 2 }}>
                <strong className="small">{item.customer}</strong>
                <span className="xs silver">{item.subject} · {item.reference} · {ago(item.at)}</span>
              </div>
              <Icon.ArrowRight size={18} />
            </Link>
          ))}
          {can('tradeins.view') && <ButtonLink to="/staff/trade-ins" block>Open approval workflow</ButtonLink>}
          {!can('tradeins.view') && can('inventory.edit') && <ButtonLink to="/staff/inventory" block>Open inventory</ButtonLink>}
        </section>
      </div>

      <div className="status-line"><span>● All systems operational</span><span>Data updated {new Date(q.dataUpdatedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} · Staff activity is audited</span></div>
    </>
  );
}
