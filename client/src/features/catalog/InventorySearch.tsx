import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { useSaved, VehicleCard, VehicleGridSkeleton } from '../../components/VehicleCard';
import { Button, Empty, ErrorState, Pager } from '../../components/ui';
import { api, qs } from '../../lib/api';
import type { Paged, Vehicle } from '../../lib/types';

interface Facets {
  facets: Record<string, { value: string; count: number }[]>;
  range: { min_price: number; max_price: number; max_mileage: number; min_year: number; max_year: number };
}

const SORTS = [
  { value: 'newest', label: 'Newest listings' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'mileage_asc', label: 'Lowest mileage' },
  { value: 'year_desc', label: 'Newest model year' },
];
const MULTI = ['make', 'bodyType', 'fuel', 'drivetrain'] as const;
const FACET_LABEL: Record<string, string> = { make: 'Make', bodyType: 'Body type', fuel: 'Fuel', drivetrain: 'Drivetrain' };

export function InventorySearch() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const saved = useSaved();

  useEffect(() => setQ(params.get('q') ?? ''), [params]);

  const get = (k: string) => params.get(k) ?? undefined;
  const list = (k: string) => (params.get(k) ?? '').split(',').filter(Boolean);
  const page = Number(params.get('page') ?? 1);

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  const toggle = (k: string, value: string) => {
    const cur = list(k);
    update({ [k]: (cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value]).join(',') || undefined });
  };

  const facets = useQuery({ queryKey: ['facets'], queryFn: () => api.get<Facets>('/vehicles/facets'), staleTime: 300_000 });
  const query = qs({ q: get('q'), make: list('make'), bodyType: list('bodyType'), fuel: list('fuel'), drivetrain: list('drivetrain'), maxPrice: get('maxPrice'), maxMileage: get('maxMileage'), minYear: get('minYear'), sort: get('sort'), page, pageSize: 12 });
  const results = useQuery({ queryKey: ['vehicles', query], queryFn: () => api.get<Paged<Vehicle>>(`/vehicles${query}`), placeholderData: keepPreviousData });

  const active = MULTI.reduce((n, k) => n + list(k).length, 0) + ['maxPrice', 'maxMileage', 'minYear'].filter((k) => params.get(k)).length;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    update({ q: q.trim() || undefined });
  };

  const filters = (
    <div className="stack-sm" aria-label="Filters">
      {MULTI.map((k) => (
        <fieldset key={k} className="filter-group" style={{ border: 0, margin: 0, borderBottom: '1px solid var(--line)' }}>
          <legend className="label" style={{ marginBottom: 8 }}>{FACET_LABEL[k]}</legend>
          <div className="row wrap" style={{ gap: 8 }}>
            {(facets.data?.facets[k] ?? []).map((f) => (
              <button key={f.value} type="button" className="chip" aria-pressed={list(k).includes(f.value)} onClick={() => toggle(k, f.value)}>
                {f.value} <span className="muted">{f.count}</span>
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="filter-group">
        <label className="label" htmlFor="f-price">Max price</label>
        <select id="f-price" className="select" value={get('maxPrice') ?? ''} onChange={(e) => update({ maxPrice: e.target.value || undefined })}>
          <option value="">Any price</option>
          {[500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000].map((p) => <option key={p} value={p}>Under ₱{p.toLocaleString('en-PH')}</option>)}
        </select>
      </div>
      <div className="filter-group">
        <label className="label" htmlFor="f-km">Max mileage (km)</label>
        <select id="f-km" className="select" value={get('maxMileage') ?? ''} onChange={(e) => update({ maxMileage: e.target.value || undefined })}>
          <option value="">Any mileage</option>
          {[20_000, 50_000, 80_000, 120_000].map((m) => <option key={m} value={m}>Under {m.toLocaleString('en-PH')} km</option>)}
        </select>
      </div>
      <div className="filter-group" style={{ borderBottom: 0 }}>
        <label className="label" htmlFor="f-year">Model year</label>
        <select id="f-year" className="select" value={get('minYear') ?? ''} onChange={(e) => update({ minYear: e.target.value || undefined })}>
          <option value="">Any year</option>
          {Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y} value={y}>{y} or newer</option>)}
        </select>
      </div>
      {active > 0 && <Button variant="ghost" onClick={() => setParams(params.get('q') ? { q: params.get('q')! } : {})}>Clear all filters</Button>}
    </div>
  );

  return (
    <div className="container">
      <div className="page-head">
        <h1 className="h1">Inventory</h1>
        <p className="silver">Every car is inspected, priced clearly and ready for a test drive.</p>
      </div>
      <form className="search-bar" role="search" onSubmit={submit} style={{ marginBottom: 16 }}>
        <Icon.Search size={18} aria-hidden />
        <label htmlFor="inv-q" className="sr-only">Search inventory</label>
        <input id="inv-q" placeholder="Make, model or keyword" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-primary" type="submit">Search</button>
      </form>
      <div className="row-between wrap" style={{ marginBottom: 16 }}>
        <Button variant="secondary" size="sm" className="hide-desktop" onClick={() => setFiltersOpen(true)} aria-expanded={filtersOpen}>
          <Icon.Sliders size={16} /> Filters{active ? ` · ${active}` : ''}
        </Button>
        <span className="small silver" aria-live="polite">{results.data ? `${results.data.total} ${results.data.total === 1 ? 'car' : 'cars'}` : ' '}</span>
        <label className="row small">
          <span className="silver">Sort</span>
          <select className="select" style={{ minHeight: 40, width: 'auto' }} value={get('sort') ?? 'newest'} onChange={(e) => update({ sort: e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
      </div>

      <div className="filters-layout" style={{ paddingBottom: 48 }}>
        <aside className="hide-mobile">{filters}</aside>
        <section>
          {results.isLoading ? <VehicleGridSkeleton n={6} /> : results.isError ? <ErrorState error={results.error} retry={results.refetch} /> : results.data!.items.length === 0 ? (
            <Empty icon={<Icon.Search />} title="No cars match those filters yet." action={<Button variant="secondary" onClick={() => setParams({})}>Clear search</Button>}>
              Try widening the price or mileage, or save a search by checking back soon. New cars arrive every week.
            </Empty>
          ) : (
            <div className="stack">
              <div className="grid-3" style={{ opacity: results.isPlaceholderData ? 0.6 : 1 }}>
                {results.data!.items.map((v) => <VehicleCard key={v.id} v={v} saved={saved} />)}
              </div>
              {results.data!.total > results.data!.pageSize && <Pager page={page} pageSize={12} total={results.data!.total} noun="cars" onPage={(p) => update({ page: String(p) })} />}
            </div>
          )}
        </section>
      </div>

      {filtersOpen && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setFiltersOpen(false)}>
          <div className="modal stack" role="dialog" aria-modal="true" aria-label="Filters">
            <div className="row-between">
              <h2 className="h2">Filters</h2>
              <button className="icon-btn" aria-label="Close filters" onClick={() => setFiltersOpen(false)}><Icon.X /></button>
            </div>
            {filters}
            <Button block onClick={() => setFiltersOpen(false)}>Show {results.data?.total ?? ''} cars</Button>
          </div>
        </div>
      )}
    </div>
  );
}
