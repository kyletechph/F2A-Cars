import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { BackLink, Button, ErrorState, Loading, Modal, SelectInput, StatusBadge, TextArea, TextInput, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { dateTime, money } from '../../lib/format';
import type { Doc, StaffApplication } from '../../lib/types';

type Resp = { application: StaffApplication };

export function ApplicationReview() {
  const { ref = '' } = useParams();
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['staff', 'application', ref], queryFn: () => api.get<Resp>(`/staff/applications/${ref}`).then((r) => r.application) });
  const reviewers = useQuery({ queryKey: ['staff', 'reviewers'], queryFn: () => api.get<{ reviewers: { id: string; name: string }[] }>('/staff/applications?pageSize=1').then((r) => r.reviewers) });
  const [note, setNote] = useState('');
  const [reject, setReject] = useState<Doc | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [request, setRequest] = useState({ docType: 'proof_of_insurance', message: '' });
  const [lenderOpen, setLenderOpen] = useState(false);
  const [lender, setLender] = useState({ decision: 'approved', lenderReference: '' });
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [blockers, setBlockers] = useState<string[] | null>(null);

  const done = (msg: string) => (r: Resp) => {
    qc.setQueryData(['staff', 'application', ref], r.application);
    qc.invalidateQueries({ queryKey: ['staff', 'applications'] });
    toast(msg);
  };
  const onErr = (e: ApiError) => {
    if (e.status === 422 && Array.isArray(e.details)) setBlockers(e.details as string[]);
    else toast(e.message, 'error');
    if (e.status === 409) q.refetch();
  };
  const m = {
    note: useMutation({ mutationFn: () => api.post<Resp>(`/staff/applications/${ref}/notes`, { note }), onSuccess: (r) => { setNote(''); done('Review note saved')(r); }, onError: onErr }),
    assign: useMutation({ mutationFn: (assigneeId: string | null) => api.patch<Resp>(`/staff/applications/${ref}/assign`, { assigneeId }), onSuccess: done('Reviewer updated'), onError: onErr }),
    review: useMutation({ mutationFn: (p: { docId: string; decision: 'verify' | 'reject'; reason?: string }) => api.post<Resp>(`/staff/applications/${ref}/documents/${p.docId}/review`, p), onSuccess: (r) => { setReject(null); setRejectReason(''); done('Document reviewed')(r); }, onError: onErr }),
    request: useMutation({ mutationFn: () => api.post<Resp>(`/staff/applications/${ref}/request-update`, request), onSuccess: (r) => { setRequestOpen(false); done('Customer notified')(r); }, onError: onErr }),
    lender: useMutation({ mutationFn: () => api.post<Resp>(`/staff/applications/${ref}/lender-decision`, lender), onSuccess: (r) => { setLenderOpen(false); done('Lender decision recorded')(r); }, onError: onErr }),
    approve: useMutation({ mutationFn: () => api.post<Resp>(`/staff/applications/${ref}/approve`, { version: q.data!.version }), onSuccess: done('Marked ready for agreement'), onError: onErr }),
    complete: useMutation({ mutationFn: () => api.post<Resp>(`/staff/applications/${ref}/complete`), onSuccess: done('Handover completed'), onError: onErr }),
    cancel: useMutation({ mutationFn: () => api.post(`/staff/applications/${ref}/cancel`, { reason: cancelReason }), onSuccess: () => { setCancelOpen(false); q.refetch(); toast('Application cancelled'); }, onError: onErr }),
  };

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} retry={q.refetch} />;
  const a = q.data!;
  const p = a.details.applicant ?? {};
  const fin = a.details.financing;
  const canReview = can('applications.review');
  const inReview = a.status === 'in_review';
  const required = a.documents.filter((d) => ['drivers_license', 'proof_of_address', 'proof_of_insurance'].includes(d.type));
  const allVerified = required.every((d) => d.status === 'verified');
  const lenderOk = a.paymentMethod !== 'finance' || a.lenderDecision === 'approved';
  const nextAction = !inReview ? null : !allVerified ? `Wait for ${required.filter((d) => d.status !== 'verified').map((d) => d.label.toLowerCase()).join(', ')} before preparing the agreement.` : !lenderOk ? 'Documents are verified. Record the lender’s decision to continue.' : 'All prerequisites are met. Mark ready for agreement.';

  return (
    <>
      <div className="ws-head">
        <div>
          <BackLink to="/staff/applications">Back to applications</BackLink>
          <h1 className="h1">Application {a.reference}</h1>
          <p>{a.customer?.name} · {a.vehicle?.title}</p>
        </div>
        <StatusBadge status={a.stage} label={a.stageLabel} />
      </div>

      <div className="ws-split">
        <div className="stack">
          {nextAction && (
            <section className="card stack" style={{ borderColor: allVerified && lenderOk ? 'var(--ok)' : 'var(--warn)' }}>
              <h2 className="h3">Next action</h2>
              <p className="small silver">{nextAction}</p>
              {canReview && <Button disabled={!allVerified || !lenderOk} loading={m.approve.isPending} onClick={() => m.approve.mutate()}>Mark ready for agreement</Button>}
              <span className="xs muted">Approval prerequisites cannot be overridden.</span>
            </section>
          )}
          <section className="card stack">
            <div className="row-between"><h2 className="h2">Required documents</h2>{canReview && inReview && <Button variant="ghost" size="sm" onClick={() => setRequestOpen(true)}>Request or replace a document</Button>}</div>
            {a.documents.map((d) => (
              <div key={d.id} className="row-between" style={{ paddingBottom: 8, borderBottom: '1px solid var(--line)' }}>
                <div className="stack-sm" style={{ gap: 0 }}>
                  <strong className="small">{d.label}</strong>
                  <span className="xs muted">{d.uploadedAt ? `Received ${dateTime(d.uploadedAt)}` : d.status === 'not_ready' ? 'Available after approval' : 'Not yet received'}{d.rejectionReason ? ` · ${d.rejectionReason}` : ''}</span>
                </div>
                <div className="row">
                  <StatusBadge status={d.status} label={d.status === 'pending_review' ? 'Scan pending review' : undefined} />
                  {d.uploadedAt && can('documents.view') && d.type !== 'purchase_agreement' && <a className="arrow-link xs" href={`/api/staff/applications/${a.reference}/documents/${d.id}/file`} target="_blank" rel="noreferrer">View securely <Icon.ArrowUpRight size={12} /></a>}
                  {canReview && inReview && d.status === 'pending_review' && (
                    <>
                      <Button size="sm" loading={m.review.isPending && m.review.variables?.docId === d.id && m.review.variables?.decision === 'verify'} onClick={() => m.review.mutate({ docId: d.id, decision: 'verify' })}>Verify</Button>
                      <Button size="sm" variant="secondary" onClick={() => setReject(d)}>Reject</Button>
                    </>
                  )}
                </div>
              </div>
            ))}
            <span className="xs muted">Every document view is recorded in the audit log.</span>
          </section>

          <section className="card stack">
            <div className="row-between"><h2 className="h2">Applicant details</h2><span className="badge ok dot">Identity {required.find((d) => d.type === 'drivers_license')?.status === 'verified' ? 'verified' : 'pending'}</span></div>
            <dl className="kv">
              <dt>Name</dt><dd>{p.firstName} {p.lastName}</dd>
              <dt>Email</dt><dd>{p.email}</dd>
              <dt>Phone</dt><dd>{p.phone}</dd>
              <dt>Address</dt><dd>{p.address?.city}, {p.address?.state ?? ''} {p.address?.zip}</dd>
              <dt>Submitted</dt><dd>{dateTime(a.submittedAt)}</dd>
              {a.paymentMethod === 'finance' && (<><dt>Employment</dt><dd style={{ textTransform: 'capitalize' }}>{String(p.employmentStatus ?? '—').replace(/_/g, ' ')}</dd><dt>Annual income</dt><dd>{money(p.annualIncomeCents)}</dd><dt>Monthly housing</dt><dd>{money(p.monthlyHousingCents)}</dd></>)}
            </dl>
          </section>

          <section className="card stack">
            <h2 className="h2">Internal notes</h2>
            {a.internalNotes.length === 0 && <p className="small silver">No notes yet.</p>}
            {a.internalNotes.map((n, i) => (
              <div key={i} className="surface small"><p>{n.body}</p><span className="xs muted">{n.author} · {dateTime(n.at)}</span></div>
            ))}
            {canReview && (
              <>
                <TextArea label="Review note" value={note} onChange={(e) => setNote(e.target.value)} hint="Visible only to authorized staff, never to the customer." maxLength={2000} />
                <Button variant="secondary" size="sm" style={{ alignSelf: 'flex-start' }} disabled={!note.trim()} loading={m.note.isPending} onClick={() => m.note.mutate()}>Save review note</Button>
              </>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card stack">
            <h2 className="h2">{a.paymentMethod === 'finance' ? 'Financing request' : 'Pay in full'}</h2>
            <dl className="kv">
              <dt>Vehicle price</dt><dd>{money(a.details.priceCents)}</dd>
              {a.details.tradeCreditCents > 0 && (<><dt>Trade-in credit</dt><dd>−{money(a.details.tradeCreditCents)}</dd></>)}
              {fin && (<><dt>Down payment</dt><dd>{money(fin.downPaymentCents)}</dd><dt>Amount financed</dt><dd>{money(fin.amountFinancedCents)}</dd><dt>Term</dt><dd>{fin.termMonths} months</dd><dt>Illustrative APR</dt><dd>{fin.aprPercent}%</dd><dt>Est. monthly</dt><dd>{money(fin.monthlyCents)}</dd></>)}
            </dl>
            {a.paymentMethod === 'finance' && (
              <>
                <StatusBadge status={a.lenderDecision === 'approved' ? 'approved' : a.lenderDecision === 'declined' ? 'declined' : 'in_review'} label={a.lenderDecision === 'approved' ? `Lender approved${a.details.lenderReference ? ` · ${a.details.lenderReference}` : ''}` : a.lenderDecision === 'declined' ? 'Lender declined' : 'Lender review pending'} />
                {canReview && inReview && a.lenderDecision === 'pending' && <Button variant="secondary" size="sm" onClick={() => setLenderOpen(true)}>Record lender decision</Button>}
              </>
            )}
            <span className="xs muted">Illustrative customer estimate. Final terms require lender approval and signed disclosures.</span>
          </section>

          {a.status === 'delivery_scheduled' && a.delivery && (
            <section className="card stack">
              <h2 className="h3">Handover</h2>
              <p className="small">{a.delivery.method === 'home' ? 'Home delivery' : 'Pickup'} · {new Date(a.delivery.scheduledFor).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} · {a.delivery.timeWindow}</p>
              {a.delivery.instructions && <p className="small silver">“{a.delivery.instructions}”</p>}
              {canReview && <Button loading={m.complete.isPending} onClick={() => m.complete.mutate()}>Mark keys handed over</Button>}
            </section>
          )}

          <section className="card stack">
            <h2 className="h3">Assigned reviewer</h2>
            <SelectInput label="Reviewer" value={a.assignedTo?.id ?? ''} disabled={!canReview || m.assign.isPending} onChange={(e) => m.assign.mutate(e.target.value || null)} options={[{ value: '', label: 'Unassigned' }, ...(reviewers.data ?? []).map((r) => ({ value: r.id, label: r.name }))]} />
          </section>

          <section className="card stack">
            <h2 className="h3">Application history</h2>
            <ul className="timeline">{a.history.map((h, i) => <li key={i}><span className="small">{dateTime(h.at)} · {h.actor ? `${h.actor} · ` : ''}{h.label}</span></li>)}</ul>
          </section>
          {canReview && !['completed', 'cancelled'].includes(a.status) && <Button variant="quiet" onClick={() => setCancelOpen(true)}>Cancel application</Button>}
        </div>
      </div>

      <Modal open={Boolean(reject)} onClose={() => setReject(null)} eyebrow="Reject document" title={`Ask for a new ${reject?.label.toLowerCase() ?? ''}?`}>
        <TextArea label="Message to customer" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} hint="Be specific: what was unclear and what a good upload looks like." />
        <Button block disabled={rejectReason.trim().length < 5} loading={m.review.isPending} onClick={() => m.review.mutate({ docId: reject!.id, decision: 'reject', reason: rejectReason })}>Send request</Button>
        <Button variant="secondary" block onClick={() => setReject(null)}>Cancel</Button>
      </Modal>

      <Modal open={requestOpen} onClose={() => setRequestOpen(false)} eyebrow="Request customer update" title="Request or replace a document">
        <SelectInput label="Document" value={request.docType} onChange={(e) => setRequest({ ...request, docType: e.target.value })} options={[{ value: 'drivers_license', label: 'Driver’s license' }, { value: 'proof_of_address', label: 'Proof of address' }, { value: 'proof_of_insurance', label: 'Proof of insurance' }]} />
        <TextArea label="Message to customer" value={request.message} onChange={(e) => setRequest({ ...request, message: e.target.value })} />
        <p className="xs muted">The document returns to “Needed” and the customer is notified. Any previous verification is cleared.</p>
        <Button block disabled={!request.message.trim()} loading={m.request.isPending} onClick={() => m.request.mutate()}>Request customer update</Button>
        <Button variant="secondary" block onClick={() => setRequestOpen(false)}>Cancel</Button>
      </Modal>

      <Modal open={lenderOpen} onClose={() => setLenderOpen(false)} eyebrow="Lender decision" title="Record the lender’s decision">
        <p className="small silver">Enter the decision exactly as received from the lender portal. Staff relay this decision; they don’t make it.</p>
        <SelectInput label="Decision" value={lender.decision} onChange={(e) => setLender({ ...lender, decision: e.target.value })} options={[{ value: 'approved', label: 'Approved' }, { value: 'declined', label: 'Declined' }]} />
        <TextInput label="Lender reference" value={lender.lenderReference} onChange={(e) => setLender({ ...lender, lenderReference: e.target.value })} />
        <Button block disabled={lender.lenderReference.trim().length < 3} loading={m.lender.isPending} onClick={() => m.lender.mutate()}>Record decision</Button>
        <Button variant="secondary" block onClick={() => setLenderOpen(false)}>Cancel</Button>
      </Modal>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} eyebrow="Cancel application" title="Close this application?">
        <p className="small silver">A reserved vehicle returns to live inventory. The customer sees your reason.</p>
        <TextArea label="Reason (customer-visible)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        <Button variant="danger" block disabled={cancelReason.trim().length < 3} loading={m.cancel.isPending} onClick={() => m.cancel.mutate()}>Cancel application</Button>
        <Button variant="secondary" block onClick={() => setCancelOpen(false)}>Keep open</Button>
      </Modal>

      <Modal open={Boolean(blockers)} onClose={() => setBlockers(null)} eyebrow="Prerequisites" title="Not ready yet.">
        <ul className="checklist">{blockers?.map((b) => <li key={b}><span className="no">—</span> {b}</li>)}</ul>
        <Button variant="secondary" block onClick={() => setBlockers(null)}>Got it</Button>
      </Modal>
    </>
  );
}
