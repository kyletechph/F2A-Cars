import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { BackLink, Button, Checkbox, ErrorState, Loading, Modal, SelectInput, StatusBadge, TextArea, TextInput, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { date, dateTime, km, money, toCents } from '../../lib/format';
import type { StaffApplication } from '../../lib/types';

interface Detail { tradeIn: StaffApplication; valuation: { lowCents: number; midCents: number; highCents: number }; policy: { defaultOfferValidityDays: number; secondReviewThresholdCents: number; requireSecondReview: boolean } }
const LABEL: Record<string, string> = { in_review: 'In review', info_requested: 'Info requested', pending_second_review: 'Awaiting second review', offer_sent: 'Offer sent', accepted: 'Accepted', declined: 'Declined', customer_declined: 'Customer declined', expired: 'Expired', completed: 'Completed' };
const dayIso = (d: Date) => d.toISOString().slice(0, 10);

export function TradeInReview() {
  const { ref = '' } = useParams();
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['staff', 'trade-in', ref], queryFn: () => api.get<Detail>(`/staff/trade-ins/${ref}`) });
  const [amount, setAmount] = useState('');
  const [expires, setExpires] = useState('');
  const [verified, setVerified] = useState(false);
  const [approveNote, setApproveNote] = useState('');
  const [info, setInfo] = useState({ requestType: 'service_history', message: '' });
  const [decline, setDecline] = useState({ reason: '', message: '' });
  const [action, setAction] = useState<'approve' | 'request_info' | 'decline'>('approve');
  const [confirm, setConfirm] = useState<null | 'approve' | 'request_info' | 'decline'>(null);
  const [conflict, setConflict] = useState<{ latestOfferCents: number | null; latestStatus: string } | null>(null);

  useEffect(() => {
    if (!q.data) return;
    const t = q.data.tradeIn;
    const pending = t.details.secondReview;
    setAmount(String(((pending?.amountCents ?? t.offerCents ?? q.data.valuation.midCents) as number) / 100));
    setExpires(pending?.expiresOn ?? dayIso(new Date(Date.now() + q.data.policy.defaultOfferValidityDays * 86_400_000)));
  }, [q.data]);

  const decide = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<{ outcome: string; tradeIn: StaffApplication }>(`/staff/trade-ins/${ref}/decision`, { ...body, version: q.data!.tradeIn.version }),
    onSuccess: (r) => {
      setConfirm(null);
      qc.invalidateQueries({ queryKey: ['staff', 'trade-in', ref] });
      qc.invalidateQueries({ queryKey: ['staff', 'trade-ins'] });
      toast({ pending_second_review: 'Escalated for second review', offer_sent: 'Offer sent to customer', info_requested: 'Information request sent', declined: 'Decision sent to customer' }[r.outcome] ?? 'Saved');
    },
    onError: (e: ApiError) => {
      if (e.status === 409 && e.details) {
        setConfirm(null);
        setConflict(e.details as { latestOfferCents: number | null; latestStatus: string });
      }
    },
  });

  const complete = useMutation({
    mutationFn: () => api.post(`/staff/trade-ins/${ref}/complete`),
    onSuccess: () => {
      toast('Trade-in completed');
      qc.invalidateQueries({ queryKey: ['staff', 'trade-in', ref] });
      qc.invalidateQueries({ queryKey: ['staff', 'trade-ins'] });
    },
    onError: (e: ApiError) => toast(e.message, 'error'),
  });

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} retry={q.refetch} />;
  const { tradeIn: t, valuation, policy } = q.data!;
  const v = t.details.vehicle ?? {};
  const c = t.details.condition ?? {};
  const car = [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ');
  const open = ['in_review', 'pending_second_review'].includes(t.status) && can('tradeins.decide');
  const pending = t.details.secondReview as { requestedBy: string; requestedByName: string; amountCents: number } | undefined;
  const ownEscalation = t.status === 'pending_second_review' && pending?.requestedBy === user?.id;
  const cents = toCents(amount);
  const needsSecond = t.status === 'in_review' && policy.requireSecondReview && cents >= policy.secondReviewThresholdCents;
  const err = decide.error as ApiError | null;

  return (
    <>
      <div className="ws-head">
        <div>
          <BackLink to="/staff/trade-ins">Back to appraisals</BackLink>
          <h1 className="h1">{car}</h1>
          <p>Trade-in {t.reference} · {t.customer?.name} · {km(v.mileage)}</p>
        </div>
        <StatusBadge status={t.status} label={LABEL[t.status]} />
      </div>

      <div className="ws-split">
      <div className="stack">
      {t.details.replies?.length > 0 && (
        <section className="card stack-sm">
          <h2 className="h3">Customer replies</h2>
          {t.details.replies.map((r: { message: string; at: string }, i: number) => <div key={i} className="surface small">{r.message}<br /><span className="xs muted">{dateTime(r.at)}</span></div>)}
        </section>
      )}

      {t.status === 'pending_second_review' && pending && (
        <div className={`alert ${ownEscalation ? 'warn' : 'brand'}`}>
          <div>{pending.requestedByName} escalated an offer of <strong>{money(pending.amountCents)}</strong>. {ownEscalation ? 'A reviewer cannot approve their own escalation. Another reviewer must confirm.' : 'Confirm the amount to send it, or request information / decline.'}</div>
        </div>
      )}

      {open ? (
        <section className="card card-flush">
          <div className="tabs" role="tablist" aria-label="Decision" style={{ padding: '0 16px' }}>
            {([['approve', 'Send an offer'], ['request_info', 'Request info'], ['decline', 'Decline']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" id={`tab-${k}`} aria-controls="decision-panel" aria-selected={action === k} onClick={() => setAction(k)}>{l}</button>
            ))}
          </div>
          <div id="decision-panel" role="tabpanel" aria-labelledby={`tab-${action}`} style={{ padding: 24 }}>
            {action === 'approve' && <div className="stack">
              <div className="grid-2">
              <TextInput label="Offer amount (₱)" hint={`Reference range ${money(valuation.lowCents)}–${money(valuation.highCents)}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={t.status === 'pending_second_review'} />
              <TextInput label="Offer expires" type="date" value={expires} min={dayIso(new Date(Date.now() + 86_400_000))} onChange={(e) => setExpires(e.target.value)} disabled={t.status === 'pending_second_review'} />
              </div>
              <TextInput label="Internal note (optional)" value={approveNote} onChange={(e) => setApproveNote(e.target.value)} />
              <p className="xs muted">The customer receives the offer in My Garage and by email. Acceptance and inspection are still required.</p>
              {needsSecond && <div className="alert warn small">Above {money(policy.secondReviewThresholdCents)}: this will go to a second reviewer before the customer sees it.</div>}
              <Checkbox checked={verified} onChange={setVerified}>I’ve verified the amount and appraisal.</Checkbox>
              <Button disabled={!verified || !Number.isFinite(cents) || cents < 100_000 || ownEscalation} onClick={() => setConfirm('approve')}>{needsSecond ? 'Escalate for second review' : 'Confirm & send offer'}</Button>
              <span className="xs muted">Approval is recorded with your identity and valuation snapshot.</span>
            </div>}
            {action === 'request_info' && <div className="stack">
              <SelectInput label="Request type" value={info.requestType} onChange={(e) => setInfo({ ...info, requestType: e.target.value })} options={[{ value: 'service_history', label: 'Service history' }, { value: 'photos', label: 'More photos' }, { value: 'title', label: 'Title status' }, { value: 'payoff', label: 'Loan payoff' }, { value: 'other', label: 'Other' }]} />
              <TextArea label="Message to customer" value={info.message} onChange={(e) => setInfo({ ...info, message: e.target.value })} placeholder="Please confirm the date of the most recent service and add any available record." />
              <p className="xs muted">The review stays open. The customer can respond from My Garage.</p>
              <Button variant="secondary" disabled={info.message.trim().length < 5} onClick={() => setConfirm('request_info')}>Send information request</Button>
            </div>}
            {action === 'decline' && <div className="stack">
              <SelectInput label="Reason (required)" value={decline.reason} onChange={(e) => setDecline({ ...decline, reason: e.target.value })} options={[{ value: '', label: 'Select a reason' }, { value: 'condition', label: 'Condition outside our criteria' }, { value: 'title_issue', label: 'Title issue' }, { value: 'mileage', label: 'Mileage outside our criteria' }, { value: 'market', label: 'Limited market demand' }, { value: 'other', label: 'Other' }]} />
              <TextArea label="Customer-visible explanation" value={decline.message} onChange={(e) => setDecline({ ...decline, message: e.target.value })} placeholder="Write a clear, respectful explanation." />
              <p className="xs muted">No offer or acquisition is created. The customer is notified.</p>
              <Button variant="danger" disabled={!decline.reason || decline.message.trim().length < 10} onClick={() => setConfirm('decline')}>Confirm decline</Button>
            </div>}
          </div>
        </section>
      ) : (
        <section className="card stack-sm">
          <h2 className="h3">Decision</h2>
          {t.offerCents && <p>Offer <strong>{money(t.offerCents)}</strong>{t.offerExpiresAt && <> · valid until {date(t.offerExpiresAt)}</>}</p>}
          {t.customerMessage && <p className="small silver">Message to customer: “{t.customerMessage}”</p>}
          {t.status === 'info_requested' && <p className="small silver">Waiting for the customer to reply.</p>}
          {t.status === 'accepted' && (
            <>
              <p className="small silver">Accepted {t.details.acceptedUse === 'apply' ? 'as credit toward a car. It completes with that purchase’s handover.' : 'as a cash sale. Complete it once the car is inspected, received and paid for.'}</p>
              {can('tradeins.decide') && t.details.acceptedUse !== 'apply' && <Button style={{ alignSelf: 'flex-start' }} loading={complete.isPending} onClick={() => complete.mutate()}>Mark car received & paid</Button>}
            </>
          )}
          {!can('tradeins.decide') && <p className="small muted">Your role can view appraisals but not decide them.</p>}
        </section>
      )}
        <section className="card stack-sm">
          <h2 className="h3">Condition (customer-reported)</h2>
          <dl className="kv small">
            <dt>Overall</dt><dd style={{ textTransform: 'capitalize' }}>{c.overall}</dd>
            <dt>Accidents</dt><dd style={{ textTransform: 'capitalize' }}>{c.accidents}</dd>
            <dt>Warning lights</dt><dd>{c.warningLights ? 'Yes' : 'No'}</dd>
            <dt>Keys · tires</dt><dd>{c.keys} · {c.tires}</dd>
            <dt>Mods · smoker</dt><dd>{c.modifications ? 'Yes' : 'No'} · {c.smoker ? 'Yes' : 'No'}</dd>
          </dl>
          {c.notes && <p className="small silver">“{c.notes}”</p>}
        </section>
      </div>
      <div className="stack">
        <section className="card stack-sm">
          <h2 className="h3">Reference valuation</h2>
          <span className="price mono">{money(valuation.midCents)}</span>
          <span className="small silver">Range {money(valuation.lowCents)}–{money(valuation.highCents)}</span>
          <span className="xs muted">Market heuristic. Second review required at {money(policy.secondReviewThresholdCents)}+.</span>
        </section>
        <section className="card stack-sm">
          <h2 className="h3">Vehicle</h2>
          <dl className="kv small">
            <dt>VIN</dt><dd className="mono">{v.vin}</dd>
            <dt>Mileage</dt><dd>{km(v.mileage)}</dd>
            <dt>Ownership</dt><dd style={{ textTransform: 'capitalize' }}>{t.details.ownership}</dd>
            <dt>ZIP</dt><dd>{t.details.zip}</dd>
          </dl>
        </section>
      <section className="card stack">
        <h2 className="h3">History</h2>
        <ul className="timeline">{t.history.map((h, i) => <li key={i}><span className="small">{dateTime(h.at)} · {h.actor ? `${h.actor} · ` : ''}{h.label}</span></li>)}</ul>
      </section>
      </div>
      </div>

      <Modal open={confirm !== null} onClose={() => setConfirm(null)} eyebrow={confirm === 'approve' ? 'Approve' : confirm === 'request_info' ? 'Request info' : 'Decline'} title={confirm === 'approve' ? (needsSecond ? `Escalate ${money(cents)}?` : `Send ${money(cents)} to ${t.customer?.name}?`) : confirm === 'request_info' ? 'Send this request?' : 'Decline this appraisal?'}>
        {confirm === 'approve' && <p className="small silver">{needsSecond ? 'A different reviewer must confirm before the customer sees it.' : `Expires ${date(expires)}. The customer is notified immediately.`}</p>}
        {confirm === 'decline' && <p className="small silver">The customer will see your explanation. This closes the appraisal.</p>}
        {err && err.status !== 409 && <div className="alert error">{err.message}</div>}
        <Button
          block
          variant={confirm === 'decline' ? 'danger' : 'primary'}
          loading={decide.isPending}
          onClick={() =>
            decide.mutate(
              confirm === 'approve'
                ? { type: 'approve', amountCents: cents, expiresOn: expires, verified: true, note: approveNote || undefined }
                : confirm === 'request_info'
                  ? { type: 'request_info', ...info }
                  : { type: 'decline', ...decline },
            )
          }
        >
          Confirm
        </Button>
        <Button variant="secondary" block onClick={() => setConfirm(null)}>Cancel</Button>
      </Modal>

      <Modal open={Boolean(conflict)} onClose={() => setConflict(null)} eyebrow="Concurrent update" title="A teammate updated this appraisal.">
        <p className="small silver">{t.reference} was updated after you opened it. Your decision has not been submitted.</p>
        <dl className="kv small">
          <dt>Latest status</dt><dd>{LABEL[conflict?.latestStatus ?? ''] ?? conflict?.latestStatus}</dd>
          <dt>Latest amount</dt><dd>{money(conflict?.latestOfferCents)}</dd>
          <dt>Your unsent amount</dt><dd>{money(cents)}</dd>
        </dl>
        <p className="xs muted">Review the current version before making a decision. Your internal draft note is preserved.</p>
        <Button block onClick={() => { setConflict(null); q.refetch(); }}>Review latest version</Button>
        <Button variant="secondary" block onClick={() => { navigator.clipboard?.writeText(approveNote || decline.message || info.message); toast('Draft note copied'); }}><Icon.File size={16} /> Copy my draft note</Button>
      </Modal>
    </>
  );
}
