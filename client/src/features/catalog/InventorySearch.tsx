import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { useSaved, VehicleCard, VehicleGridSkeleton } from '../../components/VehicleCard';
import { Button, Empty, ErrorState, Pager } from '../../components/ui';
import { api, qs } from '../../lib/api';
import { useLang } from '../../lib/i18n';
import type { Paged, Vehicle } from '../../lib/types';

interface Facets {
  facets: Record<string, { value: string; count: number }[]>;
  range: { min_price: number; max_price: number; max_mileage: number; min_year: number; max_year: number };
}

const MULTI = ['make', 'bodyType', 'fuel', 'drivetrain'] as const;
const FACET_KEY = { make: 'inv.make', bodyType: 'inv.bodyType', fuel: 'inv.fuel', drivetrain: 'inv.drivetrain' } as const;
/** Shortcuts shown above the results: the brands and body types Filipino buyers look for most. */
const POPULAR_MAKES = ['Toyota', 'Honda', 'Mitsubishi', 'Nissan', 'Ford'];
const POPULAR_BODIES = ['SUV', 'Sedan', 'MPV', 'Pickup'];
const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`;

export function InventorySearch() {
  const { t } = useLang();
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
  const query = qs({ q: get('q'), make: list('make'), bodyType: list('bodyType'), fuel: list('fuel'), drivetrain: list('drivetrain'), minPrice: get('minPrice'), maxPrice: get('maxPrice'), maxMileage: get('maxMileage'), minYear: get('minYear'), sort: get('sort'), page, pageSize: 12 });
  const results = useQuery({ queryKey: ['vehicles', query], queryFn: () => api.get<Paged<Vehicle>>(`/vehicles${query}`), placeholderData: keepPreviousData });

  const active = MULTI.reduce((n, k) => n + list(k).length, 0) + ['minPrice', 'maxPrice', 'maxMileage', 'minYear'].filter((k) => params.get(k)).length;
  const sorts = [
    { value: 'newest', label: t('sort.newest') },
    { value: 'price_asc', label: t('sort.priceAsc') },
    { value: 'price_desc', label: t('sort.priceDesc') },
    { value: 'mileage_asc', label: t('sort.mileage') },
    { value: 'year_desc', label: t('sort.year') },
  ];
  const total = results.data?.total;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    update({ q: q.trim() || undefined });
  };

  const filters = (
    <div className="stack-sm" aria-label={t('inv.filters')}>
      {MULTI.map((k) => (
        <fieldset key={k} className="filter-group" style={{ border: 0, margin: 0, borderBottom: '1px solid var(--line)' }}>
          <legend className="label" style={{ marginBottom: 8 }}>{t(FACET_KEY[k])}</legend>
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
        <label className="label" htmlFor="f-price">{t('inv.maxPrice')}</label>
        <select id="f-price" className="select" value={get('maxPrice') ?? ''} onChange={(e) => update({ maxPrice: e.target.value || undefined })}>
          <option value="">{t('inv.anyPrice')}</option>
          {[500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000].map((p) => <option key={p} value={p}>{t('inv.under', { x: peso(p) })}</option>)}
        </select>
      </div>
      <div className="filter-group">
        <label className="label" htmlFor="f-km">{t('inv.maxMileage')}</label>
        <select id="f-km" className="select" value={get('maxMileage') ?? ''} onChange={(e) => update({ maxMileage: e.target.value || undefined })}>
          <option value="">{t('inv.anyMileage')}</option>
          {[20_000, 50_000, 80_000, 120_000].map((m) => <option key={m} value={m}>{t('inv.under', { x: `${m.toLocaleString('en-PH')} km` })}</option>)}
        </select>
      </div>
      <div className="filter-group" style={{ borderBottom: 0 }}>
        <label className="label" htmlFor="f-year">{t('inv.year')}</label>
        <select id="f-year" className="select" value={get('minYear') ?? ''} onChange={(e) => update({ minYear: e.target.value || undefined })}>
          <option value="">{t('inv.anyYear')}</option>
          {Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y} value={y}>{t('inv.orNewer', { y })}</option>)}
        </select>
      </div>
      {active > 0 && <Button variant="ghost" onClick={() => setParams(params.get('q') ? { q: params.get('q')! } : {})}>{t('inv.clear')}</Button>}
    </div>
  );

  return (
    <div className="container">
      <div className="page-head">
        <h1 className="h1">{t('inv.title')}</h1>
        <p className="silver">{t('inv.sub')}</p>
      </div>
      <form className="search-bar" role="search" onSubmit={submit} style={{ marginBottom: 12 }}>
        <Icon.Search size={18} aria-hidden />
        <label htmlFor="inv-q" className="sr-only">{t('inv.searchLabel')}</label>
        <input id="inv-q" placeholder={t('home.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-primary" type="submit">{t('home.search')}</button>
      </form>

      <div className="row wrap" style={{ gap: 8, marginBottom: 16 }} aria-label={t('inv.popular')}>
        <span className="xs muted" style={{ marginRight: 4 }}>{t('inv.popular')}:</span>
        {POPULAR_MAKES.map((m) => (
          <button key={m} type="button" className="chip" aria-pressed={list('make').includes(m)} onClick={() => toggle('make', m)}>{m}</button>
        ))}
        <span aria-hidden style={{ width: 1, height: 20, background: 'var(--line-strong)', margin: '0 4px' }} />
        {POPULAR_BODIES.map((b) => (
          <button key={b} type="button" className="chip" aria-pressed={list('bodyType').includes(b)} onClick={() => toggle('bodyType', b)}>{b}</button>
        ))}
      </div>

      <div className="row-between wrap" style={{ marginBottom: 16 }}>
        <Button variant="secondary" size="sm" className="hide-desktop" onClick={() => setFiltersOpen(true)} aria-expanded={filtersOpen}>
          <Icon.Sliders size={16} /> {t('inv.filters')}{active ? ` · ${active}` : ''}
        </Button>
        <span className="small silver" aria-live="polite">{total === undefined ? ' ' : total === 1 ? t('inv.car') : t('inv.cars', { n: total })}</span>
        <label className="row small">
          <span className="silver">{t('inv.sort')}</span>
          <select className="select" style={{ minHeight: 40, width: 'auto' }} value={get('sort') ?? 'newest'} onChange={(e) => update({ sort: e.target.value })}>
            {sorts.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
      </div>

      <div className="filters-layout" style={{ paddingBottom: 48 }}>
        <aside className="hide-mobile">{filters}</aside>
        <section>
          {results.isLoading ? <VehicleGridSkeleton n={6} /> : results.isError ? <ErrorState error={results.error} retry={results.refetch} /> : results.data!.items.length === 0 ? (
            <Empty icon={<Icon.Search />} title={t('inv.empty')} action={<Button variant="secondary" onClick={() => setParams({})}>{t('inv.clearSearch')}</Button>}>
              {t('inv.emptySub')}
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
          <div className="modal stack" role="dialog" aria-modal="true" aria-label={t('inv.filters')}>
            <div className="row-between">
              <h2 className="h2">{t('inv.filters')}</h2>
              <button className="icon-btn" aria-label={t('inv.closeFilters')} onClick={() => setFiltersOpen(false)}><Icon.X /></button>
            </div>
            {filters}
            <Button block onClick={() => setFiltersOpen(false)}>{t('inv.show', { n: total ?? '' })}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
