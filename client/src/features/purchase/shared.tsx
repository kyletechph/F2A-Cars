import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { money, miles } from '../../lib/format';
import type { Application } from '../../lib/types';

export const useApplication = (ref: string) =>
  useQuery({ queryKey: ['application', ref], queryFn: () => api.get<{ application: Application }>(`/me/applications/${ref}`).then((r) => r.application) });

export function VehicleSummary({ app }: { app: Application }) {
  const v = app.vehicle!;
  return (
    <div className="card card-tight row">
      <img src={v.photos[0]} alt="" style={{ width: 104, borderRadius: 8, aspectRatio: '3/2', objectFit: 'cover' }} />
      <div className="grow stack-sm" style={{ gap: 2 }}>
        <strong>{v.title}</strong>
        <span className="small silver">{[v.trim, miles(v.mileage), v.stockId].filter(Boolean).join(' · ')}</span>
        <span className="small">{money(v.priceCents)}</span>
      </div>
    </div>
  );
}

export const EMPLOYMENT = [
  { value: 'employed_full_time', label: 'Employed full-time' },
  { value: 'employed_part_time', label: 'Employed part-time' },
  { value: 'self_employed', label: 'Self-employed' },
  { value: 'retired', label: 'Retired' },
  { value: 'student', label: 'Student' },
  { value: 'other', label: 'Other' },
];
