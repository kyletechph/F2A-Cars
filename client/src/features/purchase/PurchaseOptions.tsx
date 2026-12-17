import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BackLink, Button, ErrorState, Loading, SelectInput, Steps } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { km, money } from '../../lib/format';
import type { Application, Vehicle } from '../../lib/types';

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

  return (
    <div className="container narrow" style={{ paddingBottom: 48 }}>
      <div style={{ padding: '16px 0' }}><BackLink to={`/cars/${stockId}`}>Back</BackLink></div>
      <div className="stack-lg">
        <div className="stack-sm">
          <Steps steps={['Options', 'Details', 'Review']} current={0} />
          <h1 className="h1">Make it yours.</h1>
          <p className="silver">Choose how you’d like to move forward.</p>
        </div>

        <div className="card card-tight row-between">
          <div className="stack-sm" style={{ gap: 2 }}>
            <strong>{v.title}</strong>
            <span className="small silver">{v.trim} · {km(v.mileage)} · {v.stockId}</span>
          </div>
          <div style={{ textAlign: 'right' }}><span className="xs muted">Vehicle price</span><div className="h3">{money(price)}</div></div>
        </div>

        <fieldset className="stack-sm" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="sr-only">Payment method</legend>
          <label className="choice">
            <input type="radio" name="method" checked={method === 'finance'} onChange={() => setMethod('finance')} />
            <div className="grow stack-sm">
              <div className="row-between"><strong>Finance with F2A Quality Cars</strong>{method === 'finance' && <span className="badge red">Selected</span>}</div>
              <span className="h2">Est. {money(monthly(financed, term))} <span className="small silver">/ month</span></span>
              <span className="small silver">{money(down)} down · {term} months · {APR.toFixed(2)}% APR</span>
              {method === 'finance' && (
                <div className="grid-2" style={{ marginTop: 8 }}>
                  <SelectInput label="Down payment" value={String(down)} onChange={(e) => setDown(Number(e.target.value))} options={[0, 5_000_000, 10_000_000, 20_000_000, 30_000_000, 50_000_000].filter((d) => d < price).map((d) => ({ value: String(d), label: money(d) }))} />
                  <SelectInput label="Term" value={String(term)} onChange={(e) => setTerm(Number(e.target.value))} options={[36, 48, 60, 72].map((t) => ({ value: String(t), label: `${t} months` }))} />
                </div>
              )}
              <span className="xs muted">Illustrative estimate before tax and registration. Final terms depend on lender approval.</span>
            </div>
          </label>
          <label className="choice">
            <input type="radio" name="method" checked={method === 'cash'} onChange={() => setMethod('cash')} />
            <div className="grow stack-sm">
              <div className="row-between"><strong>Pay in full</strong>{method === 'cash' && <span className="badge red">Selected</span>}</div>
              <span className="small silver">{money(price - tradeCredit)} before tax and registration</span>
            </div>
          </label>
        </fieldset>

        <div className="card stack-sm">
          <strong>Have a car to trade?</strong>
          {accepted.length > 0 ? (
            <SelectInput label="Apply an accepted offer" value={tradeRef} onChange={(e) => setTradeRef(e.target.value)} options={[{ value: '', label: 'No trade-in' }, ...accepted.map((t) => ({ value: t.reference, label: `${t.reference} · ${money(t.offerCents)}` }))]} />
          ) : (
            <p className="small silver">Apply an accepted offer later. No trade-in is included in this estimate. <a className="link" href="/trade-in">Add a trade-in</a></p>
          )}
        </div>

        {start.error && <div className="alert error">{(start.error as ApiError).message}</div>}
        <div className="action-bar stack-sm">
          <Button block loading={start.isPending} onClick={() => start.mutate()}>{method === 'finance' ? 'Continue with financing' : 'Continue to your details'}</Button>
          <p className="xs muted" style={{ textAlign: 'center' }}>No payment is collected at this step.</p>
        </div>
      </div>
    </div>
  );
}
