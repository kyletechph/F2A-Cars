import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { Empty, ErrorState, Loading, Pager, StatusBadge } from '../../components/ui';
import { api, qs } from '../../lib/api';
import { ago, miles, money } from '../../lib/format';
import { Footnote, WsHead } from './shared';

interface Row { reference: string; customer: string; vehicle: string; mileage: number; condition: string; status: string; offerCents: number | null; submittedAt: string; valuation: { lowCents: number; midCents: number; highCents: number } }
const LABEL: Record<string, string> = { in_review: 'In review', info_requested: 'Info requested', pending_second_review: 'Second review', offer_sent: 'Offer sent', accepted: 'Accepted', declined: 'Declined', customer_declined: 'Customer declined', expired: 'Expired', completed: 'Completed' };

export function TradeIns() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const tab = params.get('tab') ?? 'review';
  const page = Number(params.get('page') ?? 1);
  const query = qs({ tab, q: params.get('q'), page, pageSize: 10 });
  const list = useQuery({ queryKey: ['staff', 'trade-ins', query], queryFn: () => api.get<{ items: Row[]; total: number; counts: Record<string, number> }>(`/staff/trade-ins${query}`), placeholderData: keepPreviousData });
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  return (
    <>
      <WsHead title="Trade-in approval" sub="Oldest submissions first. Every decision records your identity and a valuation snapshot." />
      <div className="card card-flush">
        <div className="row" style={{ padding: 16 }}>
          <form className="search-bar grow" onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() || null }); }}>
            <Icon.Search size={16} />
            <input aria-label="Search trade-ins" placeholder="Customer, vehicle or reference" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        </div>
        <div className="tabs" role="tablist" style={{ padding: '0 16px' }}>
          {[['review', 'Needs decision'], ['offers', 'Offers out'], ['closed', 'Closed']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => set({ tab: k })}>{l}<span className="count">{list.data?.counts[k] ?? 0}</span></button>
          ))}
        </div>
        {list.isLoading ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={list.refetch} /> : list.data!.items.length === 0 ? (
          <Empty icon={<Icon.Swap />} title="Queue clear.">New appraisals will land here as customers submit them.</Empty>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Trade-in / customer</th><th>Vehicle</th><th>Condition</th><th>Reference value</th><th>Status</th><th>Waiting</th><th><span className="sr-only">Open</span></th></tr></thead>
                <tbody>
                  {list.data!.items.map((r) => (
                    <tr key={r.reference}>
                      <td><span className="mono xs silver">{r.reference}</span><br /><strong>{r.customer}</strong></td>
                      <td>{r.vehicle}<br /><span className="xs muted">{miles(r.mileage)}</span></td>
                      <td style={{ textTransform: 'capitalize' }}>{r.condition ?? '—'}</td>
                      <td className="mono small">{r.offerCents ? <strong>{money(r.offerCents)}</strong> : `${money(r.valuation.lowCents)}–${money(r.valuation.highCents)}`}</td>
                      <td><StatusBadge status={r.status} label={LABEL[r.status]} /></td>
                      <td className="small silver">{ago(r.submittedAt)}</td>
                      <td><Link to={`/staff/trade-ins/${r.reference}`} className="arrow-link small">Open <Icon.ArrowRight size={14} /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} pageSize={10} total={list.data!.total} noun="trade-ins" onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </div>
      <Footnote>Reference values are a starting point from market data. The reviewer sets the final offer, and offers above the second-review threshold need a different reviewer’s approval.</Footnote>
    </>
  );
}
