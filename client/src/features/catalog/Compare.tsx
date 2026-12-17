import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { ButtonLink, Empty, ErrorState, Loading } from '../../components/ui';
import { api } from '../../lib/api';
import { useCompare } from '../../lib/compare';
import { miles, money } from '../../lib/format';
import type { Vehicle } from '../../lib/types';

const ROWS: { label: string; get: (v: Vehicle) => string | number; best?: 'min' | 'max'; raw?: (v: Vehicle) => number | null }[] = [
  { label: 'Price', get: (v) => money(v.priceCents), best: 'min', raw: (v) => v.priceCents },
  { label: 'Est. monthly', get: (v) => (v.estimate ? `${money(v.estimate.monthlyCents)}/mo` : '—'), best: 'min', raw: (v) => v.estimate?.monthlyCents ?? null },
  { label: 'Year', get: (v) => v.year, best: 'max', raw: (v) => v.year },
  { label: 'Mileage', get: (v) => miles(v.mileage), best: 'min', raw: (v) => v.mileage },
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

  return (
    <div className="container" style={{ paddingBottom: 48 }}>
      <div className="page-head row-between wrap">
        <div className="stack-sm">
          <h1 className="h1">Compare side by side.</h1>
          <p className="silver">Up to three cars. Best values are highlighted.</p>
        </div>
        {ids.length > 0 && <button className="link small" onClick={clear}>Clear comparison</button>}
      </div>
      {ids.length === 0 ? (
        <Empty icon={<Icon.Grid />} title="Nothing to compare yet." action={<ButtonLink to="/inventory">Browse inventory</ButtonLink>}>
          Tick “Compare” on up to three cars to see them side by side.
        </Empty>
      ) : q.isLoading ? <Loading /> : q.isError ? <ErrorState error={q.error} retry={q.refetch} /> : (
        <div className="card card-flush table-wrap">
          <table className="table compare-table">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Attribute</span></th>
                {q.data!.items.map((v) => (
                  <th key={v.id} scope="col" style={{ minWidth: 220, verticalAlign: 'top', paddingTop: 16 }}>
                    <div className="stack-sm">
                      <img src={v.photos[0]} alt="" style={{ borderRadius: 8, aspectRatio: '3/2', objectFit: 'cover' }} />
                      <Link to={`/cars/${v.stockId}`} className="h3" style={{ color: 'var(--chrome)', whiteSpace: 'normal' }}>{v.title}</Link>
                      <button className="link xs" style={{ alignSelf: 'flex-start' }} onClick={() => toggle(v.stockId)}>Remove</button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => {
                const vals = r.raw ? q.data!.items.map((v) => r.raw!(v)).filter((x): x is number => x !== null) : [];
                const best = r.best && vals.length > 1 ? (r.best === 'min' ? Math.min(...vals) : Math.max(...vals)) : null;
                return (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    {q.data!.items.map((v) => {
                      const isBest = best !== null && r.raw?.(v) === best;
                      return <td key={v.id} style={isBest ? { fontWeight: 700 } : undefined}>{r.get(v)}{isBest && <span className="badge ok" style={{ marginLeft: 8 }}>Best</span>}</td>;
                    })}
                  </tr>
                );
              })}
              <tr>
                <th scope="row"><span className="sr-only">Actions</span></th>
                {q.data!.items.map((v) => <td key={v.id}><ButtonLink to={`/cars/${v.stockId}`} size="sm">View car</ButtonLink></td>)}
              </tr>
            </tbody>
          </table>
          {q.data!.items.length < ids.length && <p className="small muted" style={{ padding: 16 }}>Some cars you picked are no longer available and were left out.</p>}
        </div>
      )}
    </div>
  );
}
