import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BackLink, Button, ButtonLink, ErrorState, Loading, Modal, StatusBadge, Steps, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { date, dateTime } from '../../lib/format';
import { Details, type Row } from '../../components/CarSummary';
import { costRows, MILESTONES, milestoneIndex, useApplication, VehicleSummary } from './shared';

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

  const lender = a.lenderDecision === 'approved' ? 'Approved' : a.lenderDecision === 'declined' ? 'Declined' : 'Review pending';
  return (
    <div className="container page">
      <BackLink to="/garage">My Garage</BackLink>
      <div className="row-between wrap">
        <div className="page-title">
          <h1 className="h1">Application {a.reference}</h1>
          {a.submittedAt && <p>Submitted {dateTime(a.submittedAt)}</p>}
        </div>
        <StatusBadge status={a.stage} label={a.stageLabel} />
      </div>

      {a.status !== 'cancelled' && <Steps steps={MILESTONES} current={step} />}

      {a.status === 'cancelled' && a.customerMessage && <div className="alert">{a.customerMessage}</div>}
      {needsDocs.length > 0 && a.status === 'in_review' && (
        <div className="alert warn wrap">
          <div className="grow"><strong>{needsDocs.length} document{needsDocs.length > 1 ? 's' : ''} need{needsDocs.length === 1 ? 's' : ''} attention.</strong><br /><span className="small silver">{needsDocs.map((d) => d.label).join(', ')}</span></div>
          <ButtonLink to={`/garage/applications/${ref}/documents`}>Upload</ButtonLink>
        </div>
      )}
      {a.status === 'approved' && (
        <div className="alert ok wrap">
          <div className="grow"><strong>Approved.</strong><br /><span className="small silver">Sign your agreement and pick a delivery day.</span></div>
          <ButtonLink to={`/garage/applications/${ref}/delivery`}>Continue</ButtonLink>
        </div>
      )}
      {a.lenderDecision === 'declined' && <div className="alert error">The lender couldn’t approve this request. Your team will contact you about options, including paying in full.</div>}

      <div className="split">
        <div className="split-main">
          {a.delivery && (
            <section className="card stack-sm">
              <h2 className="h3">{a.delivery.method === 'home' ? 'Home delivery' : 'Pickup'}</h2>
              <p>{date(a.delivery.scheduledFor, { weekday: 'long', month: 'long', day: 'numeric' })} · {a.delivery.timeWindow}</p>
              {a.delivery.address && <p className="small silver">{a.delivery.address.line1}, {a.delivery.address.city} {a.delivery.address.zip}</p>}
              {a.status === 'delivery_scheduled' && <div><ButtonLink to={`/garage/applications/${ref}/delivery`} variant="secondary">Reschedule</ButtonLink></div>}
            </section>
          )}
          <section className="card stack">
            <h2 className="h3">Documents</h2>
            <ul className="rows">
              {a.documents.map((d) => <li key={d.id}><strong>{d.label}</strong><StatusBadge status={d.status} /></li>)}
            </ul>
            <div><ButtonLink to={`/garage/applications/${ref}/documents`} variant="quiet">Open document center</ButtonLink></div>
          </section>
          <section className="card stack">
            <h2 className="h3">History</h2>
            <ul className="timeline">
              {a.history.map((h, i) => <li key={i}><span><strong>{h.label}</strong><br /><span className="small silver">{dateTime(h.at)}</span></span></li>)}
            </ul>
          </section>
          {['draft', 'in_review', 'approved'].includes(a.status) && (
            <div className="last"><Button variant="quiet" onClick={() => setCancelOpen(true)}>Cancel this application</Button></div>
          )}
        </div>
        <div className="split-side">
          <VehicleSummary app={a} />
          <section className="card stack">
            <h2 className="h3">{a.paymentMethod === 'finance' ? 'Financing request' : 'Payment'}</h2>
            <Details rows={[...costRows(a), ...(a.paymentMethod === 'finance' ? ([['Lender', lender]] as Row[]) : [])]} />
          </section>
        </div>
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
