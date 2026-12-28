import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { Button, Checkbox, SelectInput, Steps, TextArea, TextInput } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { km } from '../../lib/format';
import type { Application } from '../../lib/types';

interface Decoded { vin: string; matched: boolean; make: string | null; model: string | null; trim: string | null; year: number | null }
type Condition = { overall: string; accidents: string; warningLights: boolean; keys: 1 | 2; tires: string; modifications: boolean; smoker: boolean; notes: string };

const DEFAULT_CONDITION: Condition = { overall: 'good', accidents: 'none', warningLights: false, keys: 2, tires: 'good', modifications: false, smoker: false, notes: '' };
const OVERALL = [
  { value: 'excellent', label: 'Excellent', hint: 'Looks and drives like new. No repairs needed.' },
  { value: 'good', label: 'Good', hint: 'Minor wear, nothing that needs fixing.' },
  { value: 'fair', label: 'Fair', hint: 'Some cosmetic or mechanical issues.' },
  { value: 'rough', label: 'Rough', hint: 'Needs significant work.' },
];

export function TradeIn() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const [params, setParams] = useSearchParams();
  const ref = params.get('ref');
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<'vin' | 'plate'>('vin');
  const [vin, setVin] = useState('');
  const [decoded, setDecoded] = useState<Decoded | null>(null);
  const [vinError, setVinError] = useState<string | null>(null);
  const [manual, setManual] = useState({ year: '', make: '', model: '' });
  const [mileage, setMileage] = useState('');
  const [zip, setZip] = useState('');
  const [ownership, setOwnership] = useState('owned');
  const [condition, setCondition] = useState<Condition>(DEFAULT_CONDITION);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const draft = useQuery({ queryKey: ['trade-in', ref], queryFn: () => api.get<{ tradeIn: Application }>(`/me/trade-ins/${ref}`).then((r) => r.tradeIn), enabled: Boolean(ref && user && !user.isStaff) });
  useEffect(() => {
    if (!draft.data) return;
    if (draft.data.status !== 'draft') {
      navigate(`/garage/trade-ins/${draft.data.reference}`, { replace: true });
      return;
    }
    const v = draft.data.details.vehicle;
    setDecoded({ vin: v.vin, matched: Boolean(v.make), make: v.make, model: v.model, trim: v.trim, year: v.year });
    setVin(v.vin);
    setMileage(String(v.mileage));
    setZip(draft.data.details.zip);
    if (draft.data.details.condition) setCondition({ ...DEFAULT_CONDITION, ...draft.data.details.condition });
    setStep(draft.data.details.condition ? 2 : 1);
  }, [draft.data, navigate]);

  // Decode as soon as 17 valid characters are in.
  useEffect(() => {
    const v = vin.trim().toUpperCase();
    setDecoded(null);
    setVinError(null);
    // Only 17-character VINs can be decoded; chassis numbers are described by hand below.
    if (v.length !== 17 || v.includes('-')) return;
    const t = setTimeout(() => {
      api.get<Decoded>(`/vin/${v}`).then(setDecoded).catch((e: ApiError) => setVinError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [vin]);

  async function step1(e: FormEvent) {
    e.preventDefault();
    if (!user) return navigate(`/sign-in?next=${encodeURIComponent(loc.pathname)}`);
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ reference: string }>('/me/trade-ins', {
        vin: vin.trim().toUpperCase(),
        mileage: Number(mileage.replace(/\D/g, '')),
        zip,
        ownership,
        ...(decoded?.matched ? {} : { year: Number(manual.year) || undefined, make: manual.make.trim() || undefined, model: manual.model.trim() || undefined }),
      });
      if (!decoded?.matched) setDecoded({ vin, matched: true, make: manual.make, model: manual.model, trim: null, year: Number(manual.year) });
      setParams({ ref: r.reference }, { replace: true });
      setStep(1);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function step2(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/me/trade-ins/${ref}`, { condition: { ...condition, notes: condition.notes || undefined } });
      setStep(2);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/me/trade-ins/${ref}/submit`);
      navigate(`/garage/trade-ins/${ref}?submitted=1`, { replace: true });
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  const carLabel = decoded ? [decoded.year, decoded.make, decoded.model, decoded.trim].filter(Boolean).join(' ') : '';

  return (
    <div className="container page" style={{ paddingTop: 32 }}>
      <div className="page-title">
        <h1 className="h1">{['Your car. Its next chapter.', 'How’s it holding up?', 'Ready for your offer?'][step]}</h1>
        <p>{[<>A fair offer starts with a few details.</>, <>{carLabel || vin} · {km(Number(mileage.replace(/\D/g, '')))}</>, <>Check the details, then send them to our appraiser.</>][step]}</p>
      </div>
      <Steps steps={['Your car', 'Condition', 'Review']} current={step} />

      {user?.isStaff && <div className="alert warn">Trade-ins are submitted from customer accounts.</div>}
      {error && <div className="alert error" role="alert">{error}</div>}

      <div className="split">
      <div className="split-main">
      {step === 0 && (
        <form className="card stack" onSubmit={step1}>
          <h2 className="h3">Tell us about your car</h2>
          <div className="row" style={{ alignItems: 'stretch' }} role="radiogroup" aria-label="Identify by">
            <label className="choice grow"><input type="radio" name="identify" checked={mode === 'vin'} onChange={() => setMode('vin')} /><span><strong>Enter VIN</strong><span className="small silver" style={{ display: 'block' }}>Or chassis number</span></span></label>
            <label className="choice grow"><input type="radio" name="identify" checked={mode === 'plate'} onChange={() => setMode('plate')} /><span><strong>License plate</strong><span className="small silver" style={{ display: 'block' }}>Use your plate</span></span></label>
          </div>
          {mode === 'plate' ? (
            <div className="alert">Plate lookup isn’t available yet. Your VIN is on the driver-side dashboard, door jamb or registration.</div>
          ) : (
            <>
              <TextInput
                label="VIN or chassis number"
                value={vin}
                onChange={(e) => setVin(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20))}
                hint="Find it on your OR/CR, the dashboard or the door jamb. Chassis numbers like NZE141-1234567 work too."
                error={vinError ?? undefined}
                autoCapitalize="characters"
                spellCheck={false}
                className="input mono"
              />
              {decoded && (
                <div className={`alert ${decoded.matched ? 'ok' : 'warn'}`}>
                  {decoded.matched ? <><Icon.Check size={18} /> <div><strong>We found your vehicle</strong><br />{carLabel}</div></> : <div>We couldn’t match this VIN automatically. Tell us the year, make and model below.</div>}
                </div>
              )}
              {vin.length >= 5 && !decoded?.matched && (
                <div className="grid-3">
                  <TextInput label="Year" inputMode="numeric" value={manual.year} onChange={(e) => setManual({ ...manual, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="2012" />
                  <TextInput label="Make" value={manual.make} onChange={(e) => setManual({ ...manual, make: e.target.value })} placeholder="Toyota" />
                  <TextInput label="Model" value={manual.model} onChange={(e) => setManual({ ...manual, model: e.target.value })} placeholder="Corolla Altis" />
                </div>
              )}
            </>
          )}
          <div className="grid-2">
          <TextInput label="Current mileage (km)" inputMode="numeric" value={mileage} onChange={(e) => setMileage(e.target.value)} placeholder="68,500" required />
          <TextInput label="ZIP code" inputMode="numeric" value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, '').slice(0, 4))} hint="Used to calculate your local market value." required />
          </div>
          <SelectInput label="Ownership status" value={ownership} onChange={(e) => setOwnership(e.target.value)} options={[{ value: 'owned', label: 'Owned outright' }, { value: 'financed', label: 'Still paying a loan' }, { value: 'leased', label: 'Leased' }]} />
          <Button type="submit" block loading={busy} disabled={mode !== 'vin' || vin.length < 5 || (!decoded?.matched && (manual.year.length !== 4 || !manual.make.trim() || !manual.model.trim())) || !mileage || zip.length !== 4 || Boolean(vinError) || Boolean(user?.isStaff)}>
            {user ? 'Continue to condition' : 'Sign in to continue'} <Icon.ArrowRight size={16} />
          </Button>
          <p className="xs muted" style={{ textAlign: 'center' }}>Your estimate is free. No commitment required.</p>
        </form>
      )}

      {step === 1 && (
        <form className="stack" onSubmit={step2}>
          <fieldset className="card stack-sm plain-fieldset" style={{ gap: 12 }}>
            <legend className="sr-only">Overall condition</legend>
            <h2 className="h3" aria-hidden>Overall condition</h2>
            {OVERALL.map((o) => (
              <label key={o.value} className="choice">
                <input type="radio" name="overall" checked={condition.overall === o.value} onChange={() => setCondition({ ...condition, overall: o.value })} />
                <div><strong>{o.label}</strong><p className="small silver">{o.hint}</p></div>
              </label>
            ))}
          </fieldset>
          <section className="card stack">
          <h2 className="h3">A few more details</h2>
          <SelectInput label="Accident history" value={condition.accidents} onChange={(e) => setCondition({ ...condition, accidents: e.target.value })} options={[{ value: 'none', label: 'No accidents' }, { value: 'minor', label: 'Minor (cosmetic only)' }, { value: 'major', label: 'Major (structural or airbag)' }]} />
          <div className="grid-2">
            <SelectInput label="Tires" value={condition.tires} onChange={(e) => setCondition({ ...condition, tires: e.target.value })} options={[{ value: 'new', label: 'New or nearly new' }, { value: 'good', label: 'Good tread' }, { value: 'worn', label: 'Worn' }]} />
            <SelectInput label="Keys" value={String(condition.keys)} onChange={(e) => setCondition({ ...condition, keys: Number(e.target.value) as 1 | 2 })} options={[{ value: '2', label: '2 keys' }, { value: '1', label: '1 key' }]} />
          </div>
          <Checkbox checked={condition.warningLights} onChange={(v) => setCondition({ ...condition, warningLights: v })}>A warning light is on</Checkbox>
          <Checkbox checked={condition.modifications} onChange={(v) => setCondition({ ...condition, modifications: v })}>It has aftermarket modifications</Checkbox>
          <Checkbox checked={condition.smoker} onChange={(v) => setCondition({ ...condition, smoker: v })}>It’s been smoked in</Checkbox>
          <TextArea label="Anything else we should know? (optional)" value={condition.notes} onChange={(e) => setCondition({ ...condition, notes: e.target.value })} maxLength={1000} />
          <Button type="submit" block loading={busy}>Review details <Icon.ArrowRight size={16} /></Button>
          </section>
        </form>
      )}

      {step === 2 && (
        <div className="stack">
          <div className="card stack">
            <h2 className="h3">Your car</h2>
            <dl className="kv">
              <dt>Car</dt><dd>{carLabel || '—'}</dd>
              <dt>VIN</dt><dd className="mono small">{vin}</dd>
              <dt>Mileage</dt><dd>{km(Number(mileage.replace(/\D/g, '')))}</dd>
              <dt>ZIP</dt><dd>{zip}</dd>
              <dt>Condition</dt><dd style={{ textTransform: 'capitalize' }}>{condition.overall} · {condition.accidents === 'none' ? 'No accidents' : `${condition.accidents} accident`}</dd>
              <dt>Keys · tires</dt><dd>{condition.keys} · {condition.tires}</dd>
            </dl>
            <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(1)}>Edit condition</button>
          </div>
          <div className="alert small"><Icon.Info size={18} /> <span>An appraiser reviews every submission. Offers are subject to in-person condition and title verification.</span></div>
          <Button block loading={busy} onClick={submit}>Submit for appraisal</Button>
        </div>
      )}
      </div>
      <aside className="split-side">
        <section className="card stack">
          <h2 className="h3">Your car. Its real value.</h2>
          <p className="silver">Live market data and a human review. We’ll explain every part of your offer.</p>
          <ul className="checklist" style={{ gap: 12 }}>
            <li><Icon.Lock size={20} className="yes" /> Secure details</li>
            <li><Icon.Check size={20} className="yes" /> No pressure</li>
            <li><Icon.Check size={20} className="yes" /> Free, with no commitment</li>
          </ul>
        </section>
      </aside>
      </div>
    </div>
  );
}
