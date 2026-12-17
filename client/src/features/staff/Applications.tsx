import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { Button, Empty, ErrorState, Loading, Pager, StatusBadge, useToast } from '../../components/ui';
import { api, download, qs } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { Footnote, Stat, WsHead } from './shared';

interface Row { reference: string; customer: string; vehicle: string; paymentMethod: string; stage: string; submittedAt: string; assignedTo: { id: string; name: string } | null }
interface ListResponse {
  items: Row[]; total: number; page: number; pageSize: number;
  summary: { active: number; financing_review: number; documents_needed: number; ready_for_delivery: number; completed: number; cancelled: number };
  reviewers: { id: string; name: string }[];
}
const STAGE_LABEL: Record<string, string> = { documents_needed: 'Documents needed', in_review: 'Financing review', approved: 'Delivery ready', delivery_scheduled: 'Delivery scheduled', completed: 'Completed', cancelled: 'Cancelled' };

export function Applications() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const tab = params.get('tab') ?? 'active';
  const page = Number(params.get('page') ?? 1);
  const query = qs({ tab, q: params.get('q'), stage: params.get('stage'), assignedTo: params.get('assignedTo'), page, pageSize: 10 });
  const list = useQuery({ queryKey: ['staff', 'applications', query], queryFn: () => api.get<ListResponse>(`/staff/applications${query}`), placeholderData: keepPreviousData });

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  const s = list.data?.summary;

  return (
    <>
      <WsHead
        title="Keep every application moving."
        sub="Purchase applications / Review queue"
        actions={<Button variant="secondary" onClick={async () => { try { toast(`Exported ${await download(`/staff/applications/export.csv${query}`, 'applications.csv')}`); } catch (e) { toast((e as Error).message, 'error'); } }}><Icon.Download size={16} /> Export</Button>}
      />
      <div className="grid-4" style={{ marginBottom: 16 }}>
        <Stat label="Active applications" value={s?.active ?? '—'} />
        <Stat label="Financing review" value={s?.financing_review ?? '—'} />
        <Stat label="Documents needed" value={s?.documents_needed ?? '—'} />
        <Stat label="Ready for delivery" value={s?.ready_for_delivery ?? '—'} />
      </div>
      <div className="card card-flush">
        <div className="row wrap" style={{ padding: 16, gap: 12 }}>
          <form className="search-bar grow" style={{ minWidth: 260 }} onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() || null }); }}>
            <Icon.Search size={16} />
            <input aria-label="Search applications" placeholder="Name, vehicle or reference" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <select className="select" style={{ width: 'auto' }} aria-label="Status" value={params.get('stage') ?? ''} onChange={(e) => set({ stage: e.target.value || null })}>
            <option value="">All statuses</option>
            <option value="in_review">Financing review</option>
            <option value="documents_needed">Documents needed</option>
            <option value="approved">Delivery ready</option>
            <option value="delivery_scheduled">Delivery scheduled</option>
          </select>
          <select className="select" style={{ width: 'auto' }} aria-label="Assigned to" value={params.get('assignedTo') ?? ''} onChange={(e) => set({ assignedTo: e.target.value || null })}>
            <option value="">Anyone</option>
            <option value="unassigned">Unassigned</option>
            {list.data?.reviewers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
        <div className="tabs" role="tablist" style={{ padding: '0 16px' }}>
          {[['active', 'All active', s?.active], ['attention', 'Needs attention', s?.documents_needed], ['completed', 'Completed', s?.completed], ['cancelled', 'Cancelled', s?.cancelled]].map(([k, l, n]) => (
            <button key={k as string} role="tab" aria-selected={tab === k} onClick={() => set({ tab: k as string })}>{l}<span className="count">{n ?? 0}</span></button>
          ))}
        </div>
        {list.isLoading ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={list.refetch} /> : list.data!.items.length === 0 ? (
          <Empty icon={<Icon.File />} title="No applications here.">When customers submit, they’ll appear in this queue.</Empty>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Application / customer</th><th>Vehicle</th><th>Status</th><th>Submitted</th><th>Assigned to</th><th><span className="sr-only">Open</span></th></tr></thead>
                <tbody>
                  {list.data!.items.map((r) => (
                    <tr key={r.reference}>
                      <td><div className="stack-sm" style={{ gap: 0 }}><span className="mono xs silver">{r.reference}</span><strong>{r.customer}</strong></div></td>
                      <td>{r.vehicle}<br /><span className="xs muted">{r.paymentMethod === 'finance' ? 'Financing' : 'Pay in full'}</span></td>
                      <td><StatusBadge status={r.stage} label={r.stage === 'in_review' && r.paymentMethod === 'cash' ? 'Final review' : STAGE_LABEL[r.stage]} /></td>
                      <td className="small">{dateTime(r.submittedAt)}</td>
                      <td className="small">{r.assignedTo?.name ?? <span className="muted">Unassigned</span>}</td>
                      <td><Link to={`/staff/applications/${r.reference}`} className="arrow-link small">Review <Icon.ArrowRight size={14} /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} pageSize={10} total={list.data!.total} noun="applications" onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </div>
      <Footnote>Customer documents are restricted and every access is audited. Financing decisions are supplied by the lender. Staff cannot bypass missing documents or approval requirements.</Footnote>
    </>
  );
}
