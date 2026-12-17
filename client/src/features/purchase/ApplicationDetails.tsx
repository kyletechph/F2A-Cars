import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { BackLink, Button, ButtonLink, ErrorState, Loading, Modal, StatusBadge, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { date, dateTime, money } from '../../lib/format';
import { useApplication, VehicleSummary } from './shared';

const MILESTONES = ['Submitted', 'Documents', 'Review', 'Approved', 'Delivery'];
const milestoneIndex = (stage: string) => ({ documents_needed: 1, in_review: 2, approved: 3, delivery_scheduled: 4, completed: 5 })[stage] ?? 0;

export function ApplicationDetails() {
  const { ref = '' } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const app = useApplication(ref);
  const [cancelOpen, setCancelOpen] = useState(false);
  const cancel = useMutation({
    mutationFn: () => api.post(`/me/applications/${ref}/cancel`),
    onSuccess: () => {
      setCancelOpen(false);
      toast('Application cancelled');
      qc.invalidateQueries({ queryKey: ['application', ref] });
      qc.invalidateQueries({ queryKey: ['garage'] });
    },
  });

  if (app.isLoading) return <Loading />;
  if (app.isError) return <div className="container section"><ErrorState error={app.error} /></div>;
  const a = app.data!;
  const step = milestoneIndex(a.stage);
  const needsDocs = a.documents.filter((d) => d.status === 'requested' || d.status === 'rejected');
  const fin = a.details.financing;

  return (
    <div className="container narrow" style={{ paddingBottom: 48 }}>
      <div style={{ padding: '16px 0' }}><BackLink to="/garage">My Garage</BackLink></div>
      <div className="stack-lg">
        <div className="stack-sm">
          <div className="row-between"><span className="eyebrow mono">{a.reference}</span><StatusBadge status={a.stage} label={a.stageLabel} /></div>
          <h1 className="h1">Application details.</h1>
          {a.submittedAt && <p className="silver small">Submitted {dateTime(a.submittedAt)}</p>}
        </div>

        {a.status !== 'cancelled' && (
          <ol className="steps" aria-label="Progress">
            {MILESTONES.map((m, i) => (
              <li key={m} className={i === step ? 'current' : i < step ? 'done' : ''}><span className="num">{i < step ? <Icon.Check size={12} /> : i + 1}</span>{m}</li>
            ))}
          </ol>
        )}

        {a.status === 'cancelled' && a.customerMessage && <div className="alert">{a.customerMessage}</div>}
        {needsDocs.length > 0 && a.status === 'in_review' && (
          <div className="alert warn">
            <div className="grow"><strong>{needsDocs.length} document{needsDocs.length > 1 ? 's' : ''} need{needsDocs.length === 1 ? 's' : ''} attention.</strong><br /><span className="small">{needsDocs.map((d) => d.label).join(', ')}</span></div>
            <ButtonLink to={`/garage/applications/${ref}/documents`} size="sm">Upload</ButtonLink>
          </div>
        )}
        {a.status === 'approved' && (
          <div className="alert ok">
            <div className="grow"><strong>Approved.</strong> Sign your agreement and pick a delivery day.</div>
            <ButtonLink to={`/garage/applications/${ref}/delivery`} size="sm">Continue</ButtonLink>
          </div>
        )}
        {a.lenderDecision === 'declined' && <div className="alert error">The lender couldn’t approve this request. Your team will contact you about options, including paying in full.</div>}

        <VehicleSummary app={a} />

        {a.delivery && (
          <section className="card stack-sm">
            <h2 className="h3">{a.delivery.method === 'home' ? 'Home delivery' : 'Pickup'}</h2>
            <p>{date(a.delivery.scheduledFor, { weekday: 'long', month: 'long', day: 'numeric' })} · {a.delivery.timeWindow}</p>
            {a.delivery.address && <p className="small silver">{a.delivery.address.line1}, {a.delivery.address.city} {a.delivery.address.zip}</p>}
            {a.status === 'delivery_scheduled' && <ButtonLink to={`/garage/applications/${ref}/delivery`} variant="secondary" size="sm">Reschedule</ButtonLink>}
          </section>
        )}

        <section className="card stack">
          <h2 className="h3">{a.paymentMethod === 'finance' ? 'Financing request' : 'Payment'}</h2>
          <dl className="kv">
            <dt>Vehicle price</dt><dd>{money(a.details.priceCents)}</dd>
            {a.paymentMethod === 'finance' && fin && (<><dt>Down payment</dt><dd>{money(fin.downPaymentCents)}</dd><dt>Amount financed</dt><dd>{money(fin.amountFinancedCents)}</dd><dt>Est. monthly</dt><dd>{money(fin.monthlyCents)} · {fin.termMonths} mo</dd><dt>Lender</dt><dd>{a.lenderDecision === 'approved' ? 'Approved' : a.lenderDecision === 'declined' ? 'Declined' : 'Review pending'}</dd></>)}
            {a.paymentMethod === 'cash' && (<><dt>Method</dt><dd>Pay in full</dd></>)}
          </dl>
        </section>

        <section className="card stack">
          <div className="row-between"><h2 className="h3">Documents</h2><ButtonLink to={`/garage/applications/${ref}/documents`} variant="ghost" size="sm">Open document center</ButtonLink></div>
          {a.documents.map((d) => (
            <div key={d.id} className="row-between small"><span>{d.label}</span><StatusBadge status={d.status} /></div>
          ))}
        </section>

        <section className="card stack">
          <h2 className="h3">History</h2>
          <ul className="timeline">
            {a.history.map((h, i) => <li key={i}><span><strong>{h.label}</strong><br /><span className="xs muted">{dateTime(h.at)}</span></span></li>)}
          </ul>
        </section>

        {['draft', 'in_review', 'approved'].includes(a.status) && (
          <Button variant="ghost" onClick={() => setCancelOpen(true)}>Cancel this application</Button>
        )}
      </div>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this application?">
        <p className="silver">{a.status === 'approved' ? 'The car will be released for other buyers.' : 'Your documents stay private and you can apply again later.'}</p>
        {cancel.error && <div className="alert error">{(cancel.error as ApiError).message}</div>}
        <Button variant="danger" block loading={cancel.isPending} onClick={() => cancel.mutate()}>Cancel application</Button>
        <Button variant="secondary" block onClick={() => setCancelOpen(false)}>Keep it</Button>
      </Modal>
    </div>
  );
}
