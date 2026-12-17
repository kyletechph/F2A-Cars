import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { Button, Empty, ErrorState, Loading, Pager, StatusBadge, useToast } from '../../components/ui';
import { api, download, qs } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { WsHead } from './shared';

interface Event { eventId: string; occurredAt: string; actor: string | null; actorRole: string | null; action: string; resourceType: string | null; resource: string | null; resourceLabel: string | null; result: string; before: unknown; after: unknown; reason: string | null; ip: string | null }

function Json({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <span className="muted">—</span>;
  if (typeof value !== 'object') return <>{String(value)}</>;
  return (
    <dl className="kv xs" style={{ gridTemplateColumns: 'auto 1fr' }}>
      {Object.entries(value as Record<string, unknown>).map(([k, v]) => (
        <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd className="mono" style={{ wordBreak: 'break-word' }}>{typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}</dd></div>
      ))}
    </dl>
  );
}

export function AuditHistory() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [selected, setSelected] = useState<Event | null>(null);
  const page = Number(params.get('page') ?? 1);
  const filters = { q: params.get('q'), days: params.get('days') ?? '7', result: params.get('result'), resourceType: params.get('resourceType') };
  const query = qs({ ...filters, page, pageSize: 15 });
  const list = useQuery({ queryKey: ['staff', 'audit', query], queryFn: () => api.get<{ items: Event[]; total: number }>(`/staff/audit${query}`), placeholderData: keepPreviousData });
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  const sel = selected ?? list.data?.items[0] ?? null;

  return (
    <>
      <WsHead
        title="Every important action, traceable."
        sub="Audit history / Restricted to administrators"
        actions={<Button variant="secondary" onClick={async () => { try { toast(`Exported ${await download(`/staff/audit/export.csv${qs(filters)}`, 'audit.csv')}`); } catch (e) { toast((e as Error).message, 'error'); } }}><Icon.Download size={16} /> Export audit log</Button>}
      />
      <div className="card card-flush">
        <div className="row wrap" style={{ padding: 16, gap: 12 }}>
          <form className="search-bar grow" style={{ minWidth: 240 }} onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() || null }); }}>
            <Icon.Search size={16} />
            <input aria-label="Search events" placeholder="User, action or reference" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <select className="select" style={{ width: 'auto' }} aria-label="Date range" value={filters.days} onChange={(e) => set({ days: e.target.value })}>
            <option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last year</option>
          </select>
          <select className="select" style={{ width: 'auto' }} aria-label="Event type" value={filters.resourceType ?? ''} onChange={(e) => set({ resourceType: e.target.value || null })}>
            <option value="">All events</option><option value="vehicle">Inventory</option><option value="application">Applications</option><option value="trade_in">Trade-ins</option><option value="document">Document access</option><option value="user">Staff & access</option><option value="session">Sign-ins</option><option value="settings">Settings</option><option value="report">Exports</option><option value="route">Access denials</option>
          </select>
          <select className="select" style={{ width: 'auto' }} aria-label="Result" value={filters.result ?? ''} onChange={(e) => set({ result: e.target.value || null })}>
            <option value="">Any result</option><option value="success">Success</option><option value="denied">Denied</option><option value="failure">Failed</option>
          </select>
        </div>
        {list.isLoading ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={list.refetch} /> : list.data!.items.length === 0 ? <Empty icon={<Icon.Shield />} title="No events in this range." /> : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Resource</th><th>Result</th></tr></thead>
                <tbody>
                  {list.data!.items.map((e) => (
                    <tr key={e.eventId} className={sel?.eventId === e.eventId ? 'selected' : ''} onClick={() => setSelected(e)} style={{ cursor: 'pointer' }} tabIndex={0} onKeyDown={(k) => k.key === 'Enter' && setSelected(e)} aria-selected={sel?.eventId === e.eventId}>
                      <td className="small">{dateTime(e.occurredAt)}</td>
                      <td>{e.actor ?? '—'}</td>
                      <td>{e.action}</td>
                      <td className="small">{e.resource ?? e.resourceLabel ?? '—'}</td>
                      <td><StatusBadge status={e.result} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} pageSize={15} total={list.data!.total} noun="events" onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </div>

      {sel && (
        <div className="grid-2" style={{ marginTop: 16 }}>
          <section className="card stack-sm">
            <h2 className="h3">Selected event · {sel.action}</h2>
            <dl className="kv small">
              <dt>Actor</dt><dd>{sel.actor ?? '—'}{sel.actorRole ? ` · ${sel.actorRole}` : ''}</dd>
              <dt>Subject</dt><dd>{[sel.resourceLabel, sel.resource].filter(Boolean).join(' · ') || '—'}</dd>
              <dt>Timestamp</dt><dd>{new Date(sel.occurredAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</dd>
              <dt>Event ID</dt><dd className="mono">{sel.eventId}</dd>
              {sel.ip && (<><dt>IP</dt><dd className="mono">{sel.ip}</dd></>)}
            </dl>
          </section>
          <section className="card stack-sm">
            <h2 className="h3">Change record</h2>
            <div className="grid-2">
              <div><span className="xs muted">Before</span><Json value={sel.before} /></div>
              <div><span className="xs muted">After</span><Json value={sel.after} /></div>
            </div>
            {sel.reason && <p className="small">Reason: {sel.reason}</p>}
            <p className="xs muted">Immutable event · Passwords, codes and document contents are excluded.</p>
          </section>
        </div>
      )}
    </>
  );
}
