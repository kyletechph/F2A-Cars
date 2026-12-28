import { useEffect, useMemo, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { BackLink, Button, ButtonLink, Checkbox, ErrorState, Loading, SelectInput, Steps, TextArea, TextInput, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { date, km, money } from '../../lib/format';
import type { Application } from '../../lib/types';
import { MILESTONES, useApplication, VehicleSummary } from './shared';

const WINDOWS = ['9:00 AM – 11:00 AM', '10:00 AM – 12:00 PM', '1:00 PM – 3:00 PM', '3:00 PM – 5:00 PM'];

/** The next ten delivery days, starting two days out and skipping Sundays. */
function upcomingDays() {
  const out: Date[] = [];
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + 2);
  while (out.length < 10) {
    if (d.getDay() !== 0) out.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function Delivery() {
  const { ref = '' } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const app = useApplication(ref);
  const days = useMemo(upcomingDays, []);
  const [method, setMethod] = useState<'home' | 'pickup'>('home');
  const [day, setDay] = useState(iso(days[1]));
  const [win, setWin] = useState(WINDOWS[1]);
  const [instructions, setInstructions] = useState('');
  const [addr, setAddr] = useState({ line1: '', city: '', zip: '' });
  const [editAddr, setEditAddr] = useState(false);
  const [signName, setSignName] = useState('');
  const [agree, setAgree] = useState(false);

  useEffect(() => {
    const a = app.data;
    if (!a) return;
    const src = a.delivery?.address ?? a.details.applicant?.address;
    if (src) setAddr({ line1: src.line1, city: src.city, zip: src.zip });
    if (a.delivery) {
      setMethod(a.delivery.method);
      setWin(a.delivery.timeWindow);
      setInstructions(a.delivery.instructions ?? '');
    }
  }, [app.data]);

  const agreement = useQuery({
    queryKey: ['agreement', ref],
    queryFn: () => api.get<{ terms: AgreementTerms; termsHash: string; signature: { name: string; signedAt: string } | null }>(`/me/applications/${ref}/agreement`),
    enabled: ['approved', 'delivery_scheduled'].includes(app.data?.status ?? ''),
  });
  const sign = useMutation({
    mutationFn: () => api.post<{ application: Application }>(`/me/applications/${ref}/agreement/sign`, { signatureName: signName, agree: true, termsHash: agreement.data!.termsHash }),
    onSuccess: (r) => qc.setQueryData(['application', ref], r.application),
    onError: (e: ApiError) => e.status === 409 && agreement.refetch(),
  });
  const schedule = useMutation({
    mutationFn: () => api.put<{ application: Application }>(`/me/applications/${ref}/delivery`, { method, date: day, timeWindow: win, address: method === 'home' ? addr : undefined, instructions: instructions || undefined }),
    onSuccess: (r) => {
      qc.setQueryData(['application', ref], r.application);
      qc.invalidateQueries({ queryKey: ['garage'] });
      toast('Delivery confirmed');
    },
  });

  if (app.isLoading) return <Loading />;
  if (app.isError) return <div className="container section"><ErrorState error={app.error} /></div>;
  const a = app.data!;
  if (!['approved', 'delivery_scheduled'].includes(a.status)) return <Navigate to={`/garage/applications/${ref}`} replace />;
  const agreementDoc = a.documents.find((d) => d.type === 'purchase_agreement');
  const signed = agreementDoc?.status === 'verified';
  const chosen = days.find((d) => iso(d) === day);

  if (schedule.isSuccess)
    return (
      <div className="container narrow section stack-lg" style={{ textAlign: 'center', margin: '0 auto' }}>
        <div className="done-icon"><Icon.Truck size={30} /></div>
        <h1 className="h1">See you {date(a.delivery?.scheduledFor, { weekday: 'long', month: 'short', day: 'numeric' })}.</h1>
        <p className="silver">{method === 'home' ? 'Home delivery' : 'Pickup'} · {win}. Bring a valid photo ID and proof of insurance.</p>
        <ButtonLink to={`/garage/applications/${ref}`} block>View application</ButtonLink>
      </div>
    );

  return (
    <div className="container page">
      <BackLink to={`/garage/applications/${ref}`}>Application {a.reference}</BackLink>
      <Steps steps={MILESTONES} current={signed ? 4 : 3} />
      <div className="page-title">
        <h1 className="h1">{signed ? 'Pick your delivery day.' : 'Your keys are getting closer.'}</h1>
        <p>{signed ? 'Your agreement is signed.' : 'Approved. Sign your agreement, then choose a day.'}</p>
      </div>
      <div className="split">
        <div className="split-main">
        {!signed ? (
          <>
          <section className="card stack">
            <h2 className="h3">1. Sign your purchase agreement</h2>
            <p className="small silver">Read the terms below, then sign with your full legal name.</p>
            {agreement.isLoading ? <Loading label="Loading your agreement" /> : agreement.data && <AgreementSummary terms={agreement.data.terms} />}
            <TextInput label="Full legal name" autoComplete="name" value={signName} onChange={(e) => setSignName(e.target.value)} placeholder={user ? `${user.firstName} ${user.lastName}` : ''} />
            <Checkbox checked={agree} onChange={setAgree}>I’ve read the purchase agreement and agree to its terms.</Checkbox>
            {sign.error && <div className="alert error">{(sign.error as ApiError).message}</div>}
            <Button disabled={!agree || signName.trim().length < 3 || !agreement.data} loading={sign.isPending} onClick={() => sign.mutate()}>Sign agreement</Button>
          </section>
          <div className="link-row" style={{ background: 'none', color: 'var(--muted)' }}><Icon.Truck size={20} /> <strong className="grow">2. Choose a delivery day</strong> <span className="badge dot">Next</span></div>
          </>
        ) : (
          <>
            <div className="row" style={{ alignItems: 'stretch' }} role="radiogroup" aria-label="Handover method">
              <label className="choice grow"><input type="radio" name="handover" checked={method === 'home'} onChange={() => setMethod('home')} /><span><strong>Home delivery</strong><span className="small silver" style={{ display: 'block' }}>To your door</span></span></label>
              <label className="choice grow"><input type="radio" name="handover" checked={method === 'pickup'} onChange={() => setMethod('pickup')} /><span><strong>Pickup</strong><span className="small silver" style={{ display: 'block' }}>At our showroom</span></span></label>
            </div>

            {method === 'home' ? (
              <section className="card stack-sm">
                <div className="row-between"><strong>Deliver to your door</strong><button className="link small" onClick={() => setEditAddr((e) => !e)}>{editAddr ? 'Done' : 'Edit'}</button></div>
                {editAddr ? (
                  <div className="stack">
                    <TextInput label="Address" value={addr.line1} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} />
                    <div className="grid-2">
                      <TextInput label="City" value={addr.city} onChange={(e) => setAddr({ ...addr, city: e.target.value })} />
                      <TextInput label="ZIP code" value={addr.zip} onChange={(e) => setAddr({ ...addr, zip: e.target.value })} />
                    </div>
                  </div>
                ) : (
                  <p className="small silver">{user?.firstName} {user?.lastName}<br />{addr.line1}<br />{addr.city} {addr.zip}</p>
                )}
                <span className="xs muted">Delivery included · ID required at handover</span>
              </section>
            ) : (
              <section className="card stack-sm"><strong>F2A Quality Cars showroom</strong><p className="small silver">We’ll have your car detailed and ready. Plan about 45 minutes for handover.</p></section>
            )}

            <section className="card stack">
              <h2 className="h3">Choose a time</h2>
            <fieldset className="stack-sm" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
              <legend className="label" style={{ marginBottom: 8 }}>Choose a day</legend>
              <div className="row" style={{ overflowX: 'auto', paddingBottom: 4 }}>
                {days.map((d) => (
                  <button key={iso(d)} type="button" className="chip" aria-pressed={iso(d) === day} onClick={() => setDay(iso(d))} style={{ flexDirection: 'column', justifyContent: 'center', minHeight: 68, minWidth: 60, borderRadius: 8, gap: 0 }}>
                    <span className="xs muted">{d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                    <span className="h3">{String(d.getDate()).padStart(2, '0')}</span>
                  </button>
                ))}
              </div>
              <span className="xs muted">{chosen?.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} · Local time</span>
            </fieldset>
            <SelectInput label="Time window" value={win} onChange={(e) => setWin(e.target.value)} options={WINDOWS.map((w) => ({ value: w, label: w }))} />
            <TextArea label="Delivery instructions (optional)" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Call when you arrive. Visitor parking at front." maxLength={500} />

            </section>
          </>
        )}
        </div>
        <div className="split-side">
          <VehicleSummary app={a} />
          {signed && (
            <>
              <section className="card stack">
                <h2 className="h3">{method === 'home' ? 'Before we arrive' : 'Before you arrive'}</h2>
                <ul className="checklist" style={{ gap: 12 }}>
                  <li><Icon.Check size={20} className="yes" /> Valid photo ID</li>
                  <li><Icon.Check size={20} className="yes" /> Active insurance</li>
                  <li><Icon.Check size={20} className="yes" /> Final agreement signed</li>
                </ul>
              </section>
              {schedule.error && <div className="alert error" role="alert">{(schedule.error as ApiError).message}</div>}
              <div className="stack-sm">
                <Button block loading={schedule.isPending} onClick={() => schedule.mutate()}>
                  Confirm {chosen?.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} · {win.split(' – ')[0]}
                </Button>
                <p className="small muted" style={{ textAlign: 'center' }}>You can reschedule up to 24 hours before handover.</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface AgreementTerms {
  reference: string;
  vehicle: { stockId: string; vinOrChassis: string; description: string; mileageKm: number };
  priceCents: number;
  tradeCreditCents: number;
  balanceCents: number;
  paymentMethod: 'finance' | 'cash';
  financing: { downPaymentCents: number; amountFinancedCents: number; termMonths: number; aprPercent: number; monthlyCents: number } | null;
  lenderReference: string | null;
}

function AgreementSummary({ terms }: { terms: AgreementTerms }) {
  return (
    <div className="surface stack-sm">
      <strong>Purchase agreement · {terms.reference}</strong>
      <dl className="kv small">
        <dt>Vehicle</dt><dd>{terms.vehicle.description}</dd>
        <dt>VIN / chassis</dt><dd className="mono">{terms.vehicle.vinOrChassis}</dd>
        <dt>Mileage</dt><dd>{km(terms.vehicle.mileageKm)}</dd>
        <dt>Price</dt><dd>{money(terms.priceCents)}</dd>
        {terms.tradeCreditCents > 0 && (<><dt>Trade-in credit</dt><dd>−{money(terms.tradeCreditCents)}</dd></>)}
        <dt>Balance</dt><dd><strong>{money(terms.balanceCents)}</strong></dd>
        <dt>Payment</dt><dd>{terms.paymentMethod === 'finance' ? `Financing${terms.lenderReference ? ` · lender ref. ${terms.lenderReference}` : ''}` : 'Paid in full'}</dd>
        {terms.financing && (<><dt>Down payment</dt><dd>{money(terms.financing.downPaymentCents)}</dd><dt>Monthly</dt><dd>{money(terms.financing.monthlyCents)} × {terms.financing.termMonths} months (final terms per your lender)</dd></>)}
      </dl>
      <span className="xs muted">Your name, the time and these exact terms are recorded when you sign.</span>
    </div>
  );
}
