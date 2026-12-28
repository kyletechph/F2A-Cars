import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { CarSummary, type Row } from '../../components/CarSummary';
import { money } from '../../lib/format';
import type { Application } from '../../lib/types';

export const useApplication = (ref: string) =>
  useQuery({ queryKey: ['application', ref], queryFn: () => api.get<{ application: Application }>(`/me/applications/${ref}`).then((r) => r.application) });

export const VehicleSummary = ({ app, rows }: { app: Application; rows?: Row[] }) => <CarSummary v={app.vehicle!} rows={rows} />;

/** What the customer is paying, for the summary beside each step. */
export function costRows(app: Application): Row[] {
  const fin = app.details.financing;
  return [
    ['Vehicle price', money(app.details.priceCents)],
    ...(app.details.tradeCreditCents > 0 ? [['Trade-in credit', `−${money(app.details.tradeCreditCents)}`] as Row] : []),
    ...(app.paymentMethod === 'finance' && fin
      ? ([['Down payment', money(fin.downPaymentCents)], ['Amount financed', money(fin.amountFinancedCents)], ['Est. monthly', money(fin.monthlyCents)], ['Term', `${fin.termMonths} months at ${fin.aprPercent}%`]] as Row[])
      : ([['Method', 'Pay in full']] as Row[])),
  ];
}

export const BUY_STEPS = ['Options', 'Details', 'Review'];
export const MILESTONES = ['Submitted', 'Documents', 'Review', 'Approved', 'Delivery'];
export const milestoneIndex = (stage: string) => ({ documents_needed: 1, in_review: 2, approved: 3, delivery_scheduled: 4, completed: 5 })[stage] ?? 0;

export const EMPLOYMENT = [
  { value: 'employed_full_time', label: 'Employed full-time' },
  { value: 'employed_part_time', label: 'Employed part-time' },
  { value: 'self_employed', label: 'Self-employed' },
  { value: 'retired', label: 'Retired' },
  { value: 'student', label: 'Student' },
  { value: 'other', label: 'Other' },
];
