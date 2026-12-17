import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { BackLink, Button, ButtonLink, Checkbox, ErrorState, Loading, Steps } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { money } from '../../lib/format';
import type { Application } from '../../lib/types';
import { EMPLOYMENT, useApplication, VehicleSummary } from './shared';

export function ReviewPurchase() {
  const { ref = '' } = useParams();
  const qc = useQueryClient();
  const app = useApplication(ref);
  const [accurate, setAccurate] = useState(false);
  const [credit, setCredit] = useState(false);
  const [submitted, setSubmitted] = useState<Application | null>(null);

  const submit = useMutation({
    mutationFn: () => api.post<{ application: Application }>(`/me/applications/${ref}/submit`, { confirmAccurate: true, authorizeCreditInquiry: credit }),
    onSuccess: (r) => {
      setSubmitted(r.application);
      qc.invalidateQueries({ queryKey: ['garage'] });
      qc.setQueryData(['application', ref], r.application);
    },
  });

  if (submitted) return <Submitted app={submitted} />;
  if (app.isLoading) return <Loading />;
  if (app.isError) return <div className="container section"><ErrorState error={app.error} /></div>;
  const a = app.data!;
  if (a.status !== 'draft') return <Navigate to={`/garage/applications/${ref}`} replace />;
  const p = a.details.applicant ?? {};
  const fin = a.details.financing;
  const finance = a.paymentMethod === 'finance';
  const err = submit.error as ApiError | null;

  return (
    <div className="container narrow" style={{ paddingBottom: 48 }}>
      <div style={{ padding: '16px 0' }}><BackLink to={`/garage/applications/${ref}/finance`}>Edit details</BackLink></div>
      <div className="stack-lg">
        <div className="stack-sm">
          <Steps steps={['Options', 'Details', 'Review']} current={2} />
          <h1 className="h1">Review and submit.</h1>
          <p className="silver">Check everything once. You can still ask us to change things after.</p>
        </div>
        <VehicleSummary app={a} />

        <section className="card stack">
          <div className="row-between"><h2 className="h3">{finance ? 'Financing estimate' : 'Pay in full'}</h2><Link className="link small" to={`/buy/${a.vehicle?.stockId}`}>Change</Link></div>
          <dl className="kv">
            <dt>Vehicle price</dt><dd>{money(a.details.priceCents)}</dd>
            {a.details.tradeCreditCents > 0 && (<><dt>Trade-in credit</dt><dd>−{money(a.details.tradeCreditCents)}</dd></>)}
            {finance && fin && (
              <>
                <dt>Down payment</dt><dd>{money(fin.downPaymentCents)}</dd>
                <dt>Amount financed</dt><dd>{money(fin.amountFinancedCents)}</dd>
                <dt>Term</dt><dd>{fin.termMonths} months · {fin.aprPercent}% APR</dd>
                <dt>Est. monthly</dt><dd><strong>{money(fin.monthlyCents)}</strong></dd>
              </>
            )}
          </dl>
          <p className="xs muted">Illustrative estimate before tax and registration. Final terms require lender approval and signed disclosures.</p>
        </section>

        <section className="card stack">
          <div className="row-between"><h2 className="h3">Your details</h2><Link className="link small" to={`/garage/applications/${ref}/finance`}>Edit</Link></div>
          <dl className="kv">
            <dt>Name</dt><dd>{p.firstName} {p.lastName}</dd>
            <dt>Email</dt><dd>{p.email}</dd>
            <dt>Phone</dt><dd>{p.phone}</dd>
            <dt>Address</dt><dd>{p.address?.line1}, {p.address?.city} {p.address?.zip}</dd>
            {finance && (<><dt>Employment</dt><dd>{EMPLOYMENT.find((e) => e.value === p.employmentStatus)?.label ?? '—'}</dd><dt>Annual income</dt><dd>{money(p.annualIncomeCents)}</dd><dt>Monthly housing</dt><dd>{money(p.monthlyHousingCents)}</dd></>)}
          </dl>
        </section>

        <section className="card stack-sm">
          <h2 className="h3">What happens next</h2>
          <ul className="checklist">
            <li><Icon.File size={16} /> Upload your license, proof of address and insurance</li>
            {finance && <li><Icon.Shield size={16} /> The lender reviews your request</li>}
            <li><Icon.Truck size={16} /> Sign your agreement and schedule delivery</li>
          </ul>
        </section>

        <div className="stack-sm">
          <Checkbox checked={accurate} onChange={setAccurate}>I confirm these details are accurate.</Checkbox>
          {finance && <Checkbox checked={credit} onChange={setCredit}>I’ve reviewed the lender disclosures and authorize a credit inquiry for this application.</Checkbox>}
        </div>
        {err && (
          <div className="alert error" role="alert">
            <div>{err.message}{Array.isArray(err.details) && <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{(err.details as { message: string }[]).map((d, i) => <li key={i}>{d.message}</li>)}</ul>}</div>
          </div>
        )}
        <div className="action-bar">
          <Button block loading={submit.isPending} disabled={!accurate || (finance && !credit)} onClick={() => submit.mutate()}>Submit application</Button>
        </div>
      </div>
    </div>
  );
}

function Submitted({ app }: { app: Application }) {
  return (
    <div className="container narrow section stack-lg">
      <div className="empty" style={{ padding: 0 }}><div className="icon" style={{ background: 'var(--red)', color: '#fff' }}><Icon.Check /></div></div>
      <div className="stack-sm" style={{ textAlign: 'center' }}>
        <span className="eyebrow">Application {app.reference} submitted</span>
        <h1 className="h1">You’re on your way.</h1>
        <p className="silver">We’ve received your application for the {app.vehicle?.title}. Next, share a few documents so we can keep things moving.</p>
      </div>
      <div className="card stack-sm">
        {app.documents.filter((d) => d.status === 'requested').map((d) => (
          <div key={d.id} className="row-between small"><span>{d.label}</span><span className="badge warn dot">Needed</span></div>
        ))}
      </div>
      <div className="stack-sm">
        <ButtonLink to={`/garage/applications/${app.reference}/documents`} block>Upload documents</ButtonLink>
        <ButtonLink to="/garage" variant="secondary" block>Go to My Garage</ButtonLink>
      </div>
    </div>
  );
}
