import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BackLink, Button, ErrorState, Loading, SelectInput, Steps } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { money } from '../../lib/format';
import type { Application, Vehicle } from '../../lib/types';
import { CarSummary, Details, type Row } from '../../components/CarSummary';
import { Icon } from '../../components/icons';
import { BUY_STEPS } from './shared';

const APR = 8.4;
const monthly = (principal: number, months: number) => {
  const r = APR / 100 / 12;
  return Math.round((principal * r) / (1 - Math.pow(1 + r, -months)));
};

export function PurchaseOptions() {
  const { stockId = '' } = useParams();
  const navigate = useNavigate();
  const [method, setMethod] = useState<'finance' | 'cash'>('finance');
  const [down, setDown] = useState(10_000_000);
  const [term, setTerm] = useState(60);
  const [tradeRef, setTradeRef] = useState('');
  const vehicle = useQuery({ queryKey: ['vehicle', stockId], queryFn: () => api.get<{ vehicle: Vehicle }>(`/vehicles/${stockId}`) });
  const tradeIns = useQuery({ queryKey: ['trade-ins'], queryFn: () => api.get<{ items: Application[] }>('/me/trade-ins') });
  const accepted = tradeIns.data?.items.filter((t) => t.status === 'accepted' && t.details.acceptedUse === 'apply') ?? [];

  const start = useMutation({
    mutationFn: () => api.post<{ reference: string; existing: boolean }>('/me/applications', { stockId, paymentMethod: method, downPaymentCents: method === 'finance' ? down : undefined, termMonths: method === 'finance' ? term : undefined, tradeInReference: tradeRef || undefined }),
    onSuccess: (r) => navigate(`/garage/applications/${r.reference}/finance`),
  });

  if (vehicle.isLoading) return <Loading />;
  if (vehicle.isError) return <div className="container section"><ErrorState error={vehicle.error} /></div>;
  const v = vehicle.data!.vehicle;
  const price = v.priceCents ?? 0;
  const tradeCredit = accepted.find((t) => t.reference === tradeRef)?.offerCents ?? 0;
  const financed = Math.max(price - down - tradeCredit, 0);

  const finance = method === 'finance';
  const rows: Row[] = [
    ['Vehicle price', money(price)],
    ...(tradeCredit > 0 ? [['Trade-in credit', `−${money(tradeCredit)}`] as Row] : []),
    ...(finance ? ([['Down payment', money(down)], ['Amount financed', money(financed)], ['Est. monthly', money(monthly(financed, term))], ['Term', `${term} months at ${APR}%`]] as Row[]) : ([['To pay', money(Math.max(price - tradeCredit, 0))]] as Row[])),
  ];

  return (
    <div className="container page">
      <BackLink to={`/cars/${stockId}`}>Back to car</BackLink>
      <Steps steps={BUY_STEPS} current={0} />
      <div className="page-title">
        <h1 className="h1">Make it yours.</h1>
        <p>Choose how you’d like to move forward.</p>
      </div>
      <div className="split">
        <div className="split-main">
          <label className="choice">
            <input type="radio" name="method" checked={finance} onChange={() => setMethod('finance')} />
            <span><strong>Finance with F2A Quality Cars</strong><span className="small silver" style={{ display: 'block' }}>Est. {money(monthly(financed, term))} a month · {money(down)} down · {term} months</span></span>
          </label>
          {finance && (
            <section className="card stack">
              <h2 className="h3">Your plan</h2>
              <div className="stack-sm" role="group" aria-label="Down payment">
                <span className="label">Down payment</span>
                <div className="row wrap" style={{ gap: 8 }}>
                  {[0, 5_000_000, 10_000_000, 20_000_000, 30_000_000, 50_000_000].filter((d) => d < price).map((d) => <button key={d} type="button" className="chip" aria-pressed={down === d} onClick={() => setDown(d)}>{money(d)}</button>)}
                </div>
              </div>
              <div className="stack-sm" role="group" aria-label="Term">
                <span className="label">Term</span>
                <div className="row wrap" style={{ gap: 8 }}>
                  {[36, 48, 60, 72].map((m) => <button key={m} type="button" className="chip" aria-pressed={term === m} onClick={() => setTerm(m)}>{m} months</button>)}
                </div>
              </div>
              <p className="xs muted">Illustrative estimate before tax and registration. Final terms depend on lender approval.</p>
            </section>
          )}
          <label className="choice">
            <input type="radio" name="method" checked={!finance} onChange={() => setMethod('cash')} />
            <span><strong>Pay in full</strong><span className="small silver" style={{ display: 'block' }}>{money(price - tradeCredit)} before tax and registration</span></span>
          </label>
          {accepted.length > 0 ? (
            <section className="card stack-sm">
              <h2 className="h3">Have a car to trade?</h2>
              <SelectInput label="Apply an accepted offer" value={tradeRef} onChange={(e) => setTradeRef(e.target.value)} options={[{ value: '', label: 'No trade-in' }, ...accepted.map((t) => ({ value: t.reference, label: `${t.reference} · ${money(t.offerCents)}` }))]} />
            </section>
          ) : (
            <Link to="/trade-in" className="link-row">
              <Icon.Swap size={22} style={{ color: 'var(--red)', flexShrink: 0 }} />
              <span className="grow"><strong style={{ display: 'block' }}>Have a car to trade?</strong><span className="small silver">Apply an accepted offer later. It’s not included in this estimate.</span></span>
              <Icon.ArrowRight size={18} />
            </Link>
          )}
        </div>
        <div className="split-side">
          <CarSummary v={v} rows={rows} />
          <section className="card stack hide-desktop">
            <h2 className="h3">{finance ? 'Your estimate' : 'Your total'}</h2>
            <Details rows={rows} />
          </section>
          {start.error && <div className="alert error" role="alert">{(start.error as ApiError).message}</div>}
          <div className="stack-sm">
            <Button block loading={start.isPending} onClick={() => start.mutate()}>{finance ? 'Continue with financing' : 'Continue to your details'}</Button>
            <p className="small muted" style={{ textAlign: 'center' }}>No payment is collected at this step.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
