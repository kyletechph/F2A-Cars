import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { Button, ButtonLink, Empty, ErrorState, Loading, Pager, StatusBadge, useToast } from '../../components/ui';
import { api, download, qs } from '../../lib/api';
import { date, km, money } from '../../lib/format';
import type { StaffVehicle } from '../../lib/types';
import { Stat, WsHead } from './shared';

interface InventoryList { items: StaffVehicle[]; total: number; page: number; pageSize: number; counts: Record<string, number> }
const TABS = [
  ['', 'All vehicles', 'all'],
  ['live', 'Live', 'live'],
  ['reserved', 'Reserved', 'reserved'],
  ['inspection', 'Inspection', 'inspection'],
  ['draft', 'Draft', 'draft'],
  ['sold', 'Sold', 'sold'],
  ['archived', 'Archived', 'archived'],
] as const;

export function InventoryManagement() {
  const { can } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const status = params.get('status') ?? '';
  const page = Number(params.get('page') ?? 1);
  const sort = params.get('sort') ?? 'added';
  const query = qs({ q: params.get('q'), status, bodyType: params.get('bodyType'), sort, page, pageSize: 10 });
  const list = useQuery({ queryKey: ['staff', 'inventory', query], queryFn: () => api.get<InventoryList>(`/staff/inventory${query}`), placeholderData: keepPreviousData });

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const c = list.data?.counts ?? {};
  return (
    <>
      <WsHead
        title="Inventory"
        sub="One source of truth for every vehicle in the showroom."
        actions={
          <>
            <Button variant="quiet" onClick={async () => { try { toast(`Exported ${await download('/staff/inventory/export.csv', 'inventory.csv')}`); } catch (e) { toast((e as Error).message, 'error'); } }}>
            <Icon.Download size={16} /> Export
          </Button>
            {can('inventory.edit') && <ButtonLink to="/staff/inventory/new"><Icon.Plus size={18} /> Add vehicle</ButtonLink>}
          </>
        }
      />
      <div className="grid-4" style={{ marginBottom: 16 }}>
        <Stat label="Total inventory" value={c.all ?? '—'} />
        <Stat label="Live listings" value={c.live ?? 0} />
        <Stat label="Reserved" value={c.reserved ?? 0} />
        <Stat label="In inspection" value={c.inspection ?? 0} />
      </div>
      <div className="card card-flush">
        <div className="row wrap" style={{ padding: 16, gap: 12 }}>
          <form className="search-bar grow" style={{ minWidth: 260 }} onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() || null }); }}>
            <Icon.Search size={16} />
            <input aria-label="Search inventory" placeholder="Search make, model, VIN or stock ID" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <select className="select" style={{ width: 'auto' }} aria-label="Body type" value={params.get('bodyType') ?? ''} onChange={(e) => set({ bodyType: e.target.value || null })}>
            <option value="">Body type</option>
            {['SUV', 'Sedan', 'Hatchback', 'MPV', 'Pickup', 'Crossover', 'Van'].map((b) => <option key={b}>{b}</option>)}
          </select>
          <select className="select" style={{ width: 'auto' }} aria-label="Sort" value={sort} onChange={(e) => set({ sort: e.target.value })}>
            <option value="added">Recently added</option>
            <option value="price_desc">Price: high to low</option>
            <option value="price_asc">Price: low to high</option>
            <option value="title">Make & model</option>
          </select>
        </div>
        <div className="tabs" role="tablist" style={{ padding: '0 16px' }}>
          {TABS.map(([value, label, key]) => (
            <button key={key} role="tab" aria-selected={status === value} onClick={() => set({ status: value || null })}>
              {label}<span className="count">{c[key] ?? 0}</span>
            </button>
          ))}
        </div>
        {list.isLoading ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={list.refetch} /> : list.data!.items.length === 0 ? (
          <Empty icon={<Icon.Car />} title="No vehicles match.">Try another search or status.</Empty>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Car</th><th>VIN / chassis</th><th>Added</th><th>Status</th><th>Asking price</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {list.data!.items.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <div className="row">
                          <img src={v.photos[0] ?? '/f2a-logo.png'} alt="" style={{ width: 72, height: 48, objectFit: 'cover', borderRadius: 6 }} />
                          <div className="stack-sm" style={{ gap: 0 }}>
                            <strong>{v.year} {v.make} {v.model}</strong>
                            <span className="xs silver">{[v.trim, v.exteriorColor, km(v.mileage)].filter(Boolean).join(' · ')}</span>
                            <span className="xs muted">{v.stockId}</span>
                          </div>
                        </div>
                      </td>
                      <td className="mono small">{v.vin}</td>
                      <td className="small" style={{ whiteSpace: 'nowrap' }}>{date(v.createdAt, { month: 'short', day: 'numeric' })}</td>
                      <td><StatusBadge status={v.status} /></td>
                      <td className="mono"><strong>{money(v.priceCents)}</strong></td>
                      <td><Link to={`/staff/inventory/${v.stockId}`} className="arrow-link small">{can('inventory.edit') ? 'Edit' : 'View'} <Icon.ArrowRight size={14} /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} pageSize={10} total={list.data!.total} noun="vehicles" onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </div>
    </>
  );
}
