import type { ReactNode } from 'react';
import { km, money } from '../lib/format';
import type { Vehicle } from '../lib/types';

export type Row = [label: ReactNode, value: ReactNode];

/** Label on the left, value on the right. */
export function Details({ rows }: { rows: Row[] }) {
  return <dl className="kv">{rows.map(([label, value], i) => <div key={i} style={{ display: 'contents' }}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

/** The car a page is about. `rows` (costs) show on desktop only; phones get a compact row. */
export function CarSummary({ v, rows }: { v: Pick<Vehicle, 'title' | 'trim' | 'mileage' | 'stockId' | 'priceCents' | 'photos'>; rows?: Row[] }) {
  return (
    <div className="car-summary first">
      <img src={v.photos[0] ?? '/f2a-logo.png'} alt="" />
      <div className="text">
        <div className="cost">{money(v.priceCents)}</div>
        <strong className="name" style={{ display: 'block' }}>{v.title}</strong>
        <span className="small silver">{[v.trim, km(v.mileage), v.stockId].filter(Boolean).join(' · ')}</span>
        {rows && <Details rows={rows} />}
      </div>
    </div>
  );
}
