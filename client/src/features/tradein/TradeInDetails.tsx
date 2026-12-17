import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { BackLink, Button, ButtonLink, ErrorState, Loading, Modal, StatusBadge, TextArea, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { date, dateTime, miles, money } from '../../lib/format';
import type { Application } from '../../lib/types';

export function TradeInDetails() {
  const { ref = '' } = useParams();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['trade-in', ref], queryFn: () => api.get<{ tradeIn: Application }>(`/me/trade-ins/${ref}`).then((r) => r.tradeIn) });
  const [use, setUse] = useState<'cash' | 'apply'>('cash');
  const [reply, setReply] = useState('');
  const [declineOpen, setDeclineOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);

  const onDone = (r?: { tradeIn: Application }) => {
    if (r) qc.setQueryData(['trade-in', ref], r.tradeIn);
    else qc.invalidateQueries({ queryKey: ['trade-in', ref] });
    qc.invalidateQueries({ queryKey: ['garage'] });
  };
  const accept = useMutation({ mutationFn: () => api.post<{ tradeIn: Application }>(`/me/trade-ins/${ref}/accept`, { use, version: q.data!.version }), onSuccess: onDone });
  const decline = useMutation({ mutationFn: () => api.post(`/me/trade-ins/${ref}/decline`), onSuccess: () => { setDeclineOpen(false); onDone(); } });
  const respond = useMutation({ mutationFn: () => api.post<{ tradeIn: Application }>(`/me/trade-ins/${ref}/respond`, { message: reply }), onSuccess: (r) => { setReply(''); toast('Reply sent to your appraiser'); onDone(r); } });

  if (q.isLoading) return <Loading />;
  if (q.isError) return <div className="container section"><ErrorState error={q.error} /></div>;
  const t = q.data!;
  const v = t.details.vehicle ?? {};
  const car = [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ');
  const err = (accept.error ?? decline.error ?? respond.error) as ApiError | null;

  return (
    <div className="container narrow" style={{ paddingBottom: 48 }}>
      <div style={{ padding: '16px 0' }}><BackLink to="/garage">My Garage</BackLink></div>
      <div className="stack-lg">
        {params.get('submitted') && t.status === 'in_review' && (
          <div className="alert ok"><Icon.Check size={18} /> <span><strong>Submitted.</strong> Most offers are ready within one business day. We’ll notify you here and by email.</span></div>
        )}

        {t.status === 'offer_sent' ? (
          <>
            <div className="stack-sm">
              <h1 className="h1">A fair offer.<br /><span className="silver">A fresh start.</span></h1>
              <p className="small silver">Trade-in <span className="mono">{t.reference}</span> · Reviewed {dateTime(t.updatedAt).toLowerCase()}</p>
            </div>
            <span className="badge ok dot" style={{ alignSelf: 'flex-start' }}>Offer ready · valid until {date(t.offerExpiresAt, { month: 'short', day: 'numeric' })}</span>
            <div className="card stack-sm carbon-texture" style={{ textAlign: 'center' }}>
              <strong>{car}</strong>
              <span className="small silver">Your F2A Quality Cars offer</span>
              <span className="display">{money(t.offerCents)}</span>
              <span className="small silver">Based on {miles(v.mileage)}, {t.details.condition?.overall} condition and a clean title.</span>
              <span className="xs muted">Subject to in-person condition and title verification. No obligation · No listing hassle</span>
            </div>
            <fieldset className="stack-sm" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="h3" style={{ marginBottom: 8 }}>Choose your next move</legend>
              <label className="choice"><input type="radio" checked={use === 'cash'} onChange={() => setUse('cash')} /><div><strong>Sell for cash</strong><p className="small silver">Receive a payout after inspection and transfer.</p></div></label>
              <label className="choice"><input type="radio" checked={use === 'apply'} onChange={() => setUse('apply')} /><div><strong>Put it toward my next car</strong><p className="small silver">Apply the accepted value during your purchase.</p></div></label>
            </fieldset>
            {err && <div className="alert error">{err.message}{err.status === 409 && <> <button className="link" onClick={() => q.refetch()}>Review latest</button></>}</div>}
            <div className="action-bar stack-sm">
              <Button block loading={accept.isPending} onClick={() => accept.mutate()}>Accept offer & schedule inspection</Button>
              <div className="grid-2" style={{ gap: 8 }}>
                <Button variant="secondary" onClick={() => setAskOpen(true)}>Ask about my offer</Button>
                <Button variant="ghost" onClick={() => setDeclineOpen(true)}>Decline offer</Button>
              </div>
            </div>
          </>
        ) : t.status === 'accepted' ? (
          <div className="stack-lg" style={{ textAlign: 'center' }}>
            <div className="empty" style={{ padding: 0 }}><div className="icon" style={{ background: 'var(--red)', color: '#fff' }}><Icon.Check /></div></div>
            <div className="stack-sm">
              <span className="eyebrow">Offer accepted · {t.reference}</span>
              <h1 className="h1">It’s a deal.</h1>
              <p className="silver">{money(t.offerCents)} for your {car}. {t.details.acceptedUse === 'apply' ? 'Apply it when you choose your next car.' : 'Your payout follows inspection and title transfer.'}</p>
            </div>
            <div className="card stack-sm" style={{ textAlign: 'left' }}>
              <strong>Bring to your inspection</strong>
              <ul className="checklist">
                <li><Icon.Check size={16} className="yes" /> Vehicle title or lender payoff details</li>
                <li><Icon.Check size={16} className="yes" /> Both keys</li>
                <li><Icon.Check size={16} className="yes" /> Valid photo ID</li>
              </ul>
            </div>
            {t.details.acceptedUse === 'apply' ? <ButtonLink to="/inventory" block>Find your next car</ButtonLink> : <ButtonLink to="/garage" block>Back to My Garage</ButtonLink>}
          </div>
        ) : (
          <>
            <div className="stack-sm">
              <div className="row-between"><span className="eyebrow mono">{t.reference}</span><StatusBadge status={t.stage} label={t.stageLabel} /></div>
              <h1 className="h1">{car || 'Your trade-in'}</h1>
              <p className="small silver">{miles(v.mileage)} · Submitted {dateTime(t.submittedAt).toLowerCase()}</p>
            </div>
            {t.status === 'in_review' && <div className="alert"><Icon.History size={18} /> <span>An appraiser is reviewing your car. You’ll get an offer here, usually within one business day.</span></div>}
            {t.status === 'info_requested' && (
              <div className="card stack" style={{ borderColor: 'var(--warn)' }}>
                <strong>A quick question from your appraiser</strong>
                <p className="silver">{t.customerMessage}</p>
                <TextArea label="Your reply" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} />
                {respond.error && <div className="alert error">{(respond.error as ApiError).message}</div>}
                <Button loading={respond.isPending} disabled={!reply.trim()} onClick={() => respond.mutate()}>Send reply</Button>
              </div>
            )}
            {(t.status === 'declined' || t.status === 'customer_declined' || t.status === 'expired') && (
              <div className="card stack-sm">
                <strong>{t.status === 'declined' ? 'We can’t make an offer this time.' : t.status === 'expired' ? 'This offer has expired.' : 'You declined this offer.'}</strong>
                {t.customerMessage && <p className="silver small">{t.customerMessage}</p>}
                <ButtonLink to="/trade-in" variant="secondary">Start a new appraisal</ButtonLink>
              </div>
            )}
          </>
        )}

        {t.history.length > 0 && t.status !== 'accepted' && (
          <section className="card stack">
            <h2 className="h3">History</h2>
            <ul className="timeline">{t.history.map((h, i) => <li key={i}><span><strong>{h.label}</strong><br /><span className="xs muted">{dateTime(h.at)}</span></span></li>)}</ul>
          </section>
        )}
      </div>

      <Modal open={declineOpen} onClose={() => setDeclineOpen(false)} title="Decline this offer?">
        <p className="silver">You can always request a new appraisal later. This offer won’t be available again.</p>
        <Button variant="danger" block loading={decline.isPending} onClick={() => decline.mutate()}>Decline offer</Button>
        <Button variant="secondary" block onClick={() => setDeclineOpen(false)}>Keep my offer</Button>
      </Modal>
      <Modal open={askOpen} onClose={() => setAskOpen(false)} title="Questions about your offer?">
        <p className="silver">Your appraiser can walk you through the market data and condition notes behind the number.</p>
        <ButtonLink to="/help" block>Contact us</ButtonLink>
        <Button variant="secondary" block onClick={() => setAskOpen(false)}>Close</Button>
      </Modal>
    </div>
  );
}
