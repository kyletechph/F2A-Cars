import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { BackLink, Button, ButtonLink, Checkbox, ErrorState, Loading, Steps } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { money } from '../../lib/format';
import type { Application } from '../../lib/types';
import { Details, type Row } from '../../components/CarSummary';
import { BUY_STEPS, costRows, EMPLOYMENT, useApplication, VehicleSummary } from './shared';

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
  const finance = a.paymentMethod === 'finance';
  const err = submit.error as ApiError | null;

  return (
    <div className="container page">
      <BackLink to={`/garage/applications/${ref}/finance`}>Back</BackLink>
      <Steps steps={BUY_STEPS} current={2} />
      <div className="page-title">
        <h1 className="h1">Review and submit.</h1>
        <p>Check everything once. You can still ask us to change things after.</p>
      </div>
      <div className="split">
        <div className="split-main">
          <section className="card stack">
            <div className="row-between"><h2 className="h3">{finance ? 'Financing estimate' : 'Pay in full'}</h2><Link className="link small" to={`/buy/${a.vehicle?.stockId}`}>Change</Link></div>
            <Details rows={costRows(a)} />
            <p className="xs muted">Illustrative estimate before tax and registration. Final terms require lender approval and signed disclosures.</p>
          </section>

          <section className="card stack">
            <div className="row-between"><h2 className="h3">Your details</h2><Link className="link small" to={`/garage/applications/${ref}/finance`}>Edit</Link></div>
            <Details
              rows={[
                ['Name', `${p.firstName ?? ''} ${p.lastName ?? ''}`],
                ['Email', p.email],
                ['Phone', p.phone],
                ['Address', `${p.address?.line1 ?? ''}, ${p.address?.city ?? ''} ${p.address?.zip ?? ''}`],
                ...(finance ? ([['Employment', EMPLOYMENT.find((e) => e.value === p.employmentStatus)?.label ?? '—'], ['Annual income', money(p.annualIncomeCents)], ['Monthly housing', money(p.monthlyHousingCents)]] as Row[]) : []),
              ]}
            />
          </section>

          <section className="card stack">
            <h2 className="h3">What happens next</h2>
            <ul className="checklist" style={{ gap: 12 }}>
              <li><Icon.File size={20} /> Upload your license, proof of address and insurance</li>
              {finance && <li><Icon.Shield size={20} /> The lender reviews your request</li>}
              <li><Icon.Truck size={20} /> Sign your agreement and schedule delivery</li>
            </ul>
          </section>
        </div>
        <div className="split-side">
          <VehicleSummary app={a} />
          <Checkbox checked={accurate} onChange={setAccurate}>I confirm these details are accurate.</Checkbox>
          {finance && <Checkbox checked={credit} onChange={setCredit}>I’ve reviewed the lender disclosures and authorize a credit inquiry for this application.</Checkbox>}
          {err && (
            <div className="alert error" role="alert">
              <div>{err.message}{Array.isArray(err.details) && <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{(err.details as { message: string }[]).map((d, i) => <li key={i}>{d.message}</li>)}</ul>}</div>
            </div>
          )}
          <Button block loading={submit.isPending} disabled={!accurate || (finance && !credit)} onClick={() => submit.mutate()}>Submit application</Button>
        </div>
      </div>
    </div>
  );
}

function Submitted({ app }: { app: Application }) {
  return (
    <div className="container narrow section stack-lg" style={{ margin: '0 auto' }}>
      <div className="done-icon"><Icon.Check size={30} /></div>
      <div className="stack-sm" style={{ textAlign: 'center' }}>
        <span className="eyebrow">Application {app.reference} submitted</span>
        <h1 className="h1">You’re on your way.</h1>
        <p className="silver">We’ve received your application for the {app.vehicle?.title}. Next, share a few documents so we can keep things moving.</p>
      </div>
      <section className="card stack">
        <h2 className="h3">Documents we need</h2>
        <ul className="rows">
          {app.documents.filter((d) => d.status === 'requested').map((d) => (
            <li key={d.id}><strong>{d.label}</strong><span className="badge warn dot">Needed</span></li>
          ))}
        </ul>
      </section>
      <div className="stack-sm">
        <ButtonLink to={`/garage/applications/${app.reference}/documents`} block>Upload documents</ButtonLink>
        <ButtonLink to="/garage" variant="secondary" block>Go to My Garage</ButtonLink>
      </div>
    </div>
  );
}
