import type { CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { Button, ButtonLink, Empty, ErrorState, Loading } from '../../components/ui';
import { api } from '../../lib/api';
import { useCompare } from '../../lib/compare';
import { km, money } from '../../lib/format';
import type { Vehicle } from '../../lib/types';

const ROWS: { label: string; get: (v: Vehicle) => string | number; best?: 'min' | 'max'; raw?: (v: Vehicle) => number | null }[] = [
  { label: 'Price', get: (v) => money(v.priceCents), best: 'min', raw: (v) => v.priceCents },
  { label: 'Est. monthly', get: (v) => (v.estimate ? `${money(v.estimate.monthlyCents)}/mo` : '—'), best: 'min', raw: (v) => v.estimate?.monthlyCents ?? null },
  { label: 'Year', get: (v) => v.year, best: 'max', raw: (v) => v.year },
  { label: 'Mileage', get: (v) => km(v.mileage), best: 'min', raw: (v) => v.mileage },
  { label: 'Trim', get: (v) => v.trim ?? '—' },
  { label: 'Engine', get: (v) => v.engine ?? '—' },
  { label: 'Fuel', get: (v) => v.fuel ?? '—' },
  { label: 'Drivetrain', get: (v) => v.drivetrain ?? '—' },
  { label: 'Body', get: (v) => v.bodyType ?? '—' },
  { label: 'Color', get: (v) => v.exteriorColor ?? '—' },
];

export function Compare() {
  const { ids, toggle, clear } = useCompare();
  const q = useQuery({ queryKey: ['compare', ids], queryFn: () => api.get<{ items: Vehicle[] }>(`/vehicles/compare?ids=${ids.join(',')}`), enabled: ids.length > 0 });

  const items = q.data?.items ?? [];
  return (
    <div className="container page">
      <div className="row-between wrap">
        <div className="page-title">
          <h1 className="h1">Compare side by side.</h1>
          <p>Up to three cars. Best values are in green.</p>
        </div>
        {ids.length > 0 && <button className="link small" onClick={clear}>Clear comparison</button>}
      </div>
      {ids.length === 0 ? (
        <Empty icon={<Icon.Grid />} title="Nothing to compare yet." action={<ButtonLink to="/inventory">Browse inventory</ButtonLink>}>
          Tick “Compare” on up to three cars to see them side by side.
        </Empty>
      ) : q.isLoading ? <Loading /> : q.isError ? <ErrorState error={q.error} retry={q.refetch} /> : (
        <div role="table" aria-label="Car comparison" style={{ '--n': Math.max(items.length, 1) } as CSSProperties}>
          <div role="row" className="cmp-row top">
            <div role="columnheader" className="stack-sm hide-mobile">
              <strong>{items.length} of 3 cars</strong>
              {items.length < 3 && <ButtonLink to="/inventory" variant="quiet"><Icon.Plus size={18} /> Add a car</ButtonLink>}
            </div>
            {items.map((v) => (
              <div key={v.id} role="columnheader" className="stack-sm">
                <img src={v.photos[0] ?? '/f2a-logo.png'} alt="" />
                <strong>{v.title}</strong>
                <ButtonLink to={`/cars/${v.stockId}`} variant="secondary" block>View car</ButtonLink>
                <Button variant="quiet" block aria-label={`Remove ${v.title}`} onClick={() => toggle(v.stockId)}>Remove</Button>
              </div>
            ))}
          </div>
          {ROWS.map((r) => {
            const vals = r.raw ? items.map((v) => r.raw!(v)).filter((x): x is number => x !== null) : [];
            // Only call out a best value when the cars actually differ.
            const best = r.best && new Set(vals).size > 1 ? (r.best === 'min' ? Math.min(...vals) : Math.max(...vals)) : null;
            return (
              <div key={r.label} role="row" className="cmp-row">
                <span role="rowheader">{r.label}</span>
                {items.map((v) => {
                  const isBest = best !== null && r.raw?.(v) === best;
                  return <span key={v.id} role="cell" className={isBest ? 'best' : ''}>{r.get(v)}{isBest && <span className="badge ok dot">Best</span>}</span>;
                })}
              </div>
            );
          })}
          {items.length < ids.length && <p className="small muted" style={{ paddingTop: 16 }}>Some cars you picked are no longer available and were left out.</p>}
        </div>
      )}
    </div>
  );
}
