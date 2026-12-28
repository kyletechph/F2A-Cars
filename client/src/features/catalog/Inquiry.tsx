import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { BackLink, Button, ButtonLink, ErrorState, Loading, TextArea, TextInput } from '../../components/ui';
import { CarSummary } from '../../components/CarSummary';
import { ContactButtons } from '../../components/VisitUs';
import { api, ApiError } from '../../lib/api';
import { dateTime } from '../../lib/format';
import type { Vehicle } from '../../lib/types';

const TOPICS = [
  { value: 'availability', label: 'Is it still available?' },
  { value: 'test_drive', label: 'Book a test drive' },
  { value: 'financing', label: 'Financing questions' },
  { value: 'trade_in', label: 'Trading in my car' },
  { value: 'other', label: 'Something else' },
];

export function Inquiry() {
  const { stockId = '' } = useParams();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['vehicle', stockId], queryFn: () => api.get<{ vehicle: Vehicle }>(`/vehicles/${stockId}`) });
  const [form, setForm] = useState({ name: user ? `${user.firstName} ${user.lastName}` : '', email: user?.email ?? '', phone: '', topic: 'availability', message: '', contactPreference: 'email' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reference: string; vehicle: string; createdAt: string } | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.isError) return <div className="container section"><ErrorState error={q.error} /></div>;
  const v = q.data!.vehicle;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      setDone(await api.post('/inquiries', { stockId, ...form, phone: form.phone || undefined, message: form.message || undefined }));
    } catch (err) {
      const fe = (err as ApiError).fieldErrors();
      setErrors(Object.keys(fe).length ? fe : { form: (err as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="container narrow section stack-lg">
        <div className="done-icon"><Icon.Check size={30} /></div>
        <div className="stack-sm" style={{ textAlign: 'center' }}>
          <span className="eyebrow">Inquiry received · {done.reference}</span>
          <h1 className="h1">We’re on it.</h1>
          <p className="silver">A specialist will reach out by {form.contactPreference} within one business day about the {done.vehicle}.</p>
        </div>
        <div className="card kv">
          <dt>Reference</dt><dd className="mono">{done.reference}</dd>
          <dt>Car</dt><dd>{done.vehicle}</dd>
          <dt>Received</dt><dd>{dateTime(done.createdAt)}</dd>
        </div>
        <div className="stack-sm">
          <ButtonLink to={`/cars/${v.stockId}`} block>Back to the car</ButtonLink>
          <ButtonLink to="/inventory" variant="secondary" block>Keep browsing</ButtonLink>
        </div>
      </div>
    );

  return (
    <div className="container page">
      <BackLink to={`/cars/${v.stockId}`}>Back to car</BackLink>
      <div className="page-title">
        <h1 className="h1">Ask us anything.</h1>
        <p>A real person replies, usually within a few hours.</p>
      </div>
      <div className="split">
        <form className="split-main" onSubmit={submit} noValidate>
          {errors.form && <div className="alert error" role="alert">{errors.form}</div>}
          <fieldset className="card stack plain-fieldset">
            <legend className="sr-only">What can we help with?</legend>
            <span className="h3" aria-hidden style={{ fontWeight: 700 }}>What can we help with?</span>
            <div className="row wrap" style={{ gap: 8 }}>
              {TOPICS.map((o) => <button key={o.value} type="button" className="chip" aria-pressed={form.topic === o.value} onClick={() => setForm({ ...form, topic: o.value })}>{o.label}</button>)}
            </div>
          </fieldset>
          <section className="card stack">
            <h2 className="h3">Your details</h2>
            <TextInput label="Full name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} required />
            <div className="grid-2">
              <TextInput label="Email" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} required />
              <TextInput label="Mobile number (optional)" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={errors.phone} />
            </div>
            <TextArea label="Message (optional)" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} maxLength={2000} />
            <fieldset className="plain-fieldset">
              <legend className="label" style={{ marginBottom: 8 }}>Best way to reach you</legend>
              <div className="row wrap" style={{ gap: 8 }}>
                {['email', 'phone', 'text'].map((c) => (
                  <button type="button" className="chip" key={c} aria-pressed={form.contactPreference === c} onClick={() => setForm({ ...form, contactPreference: c })}>{c[0].toUpperCase() + c.slice(1)}</button>
                ))}
              </div>
            </fieldset>
            <Button type="submit" block loading={busy}>Send inquiry</Button>
            <p className="xs muted">We use your details only to answer this inquiry.</p>
          </section>
        </form>
        <div className="split-side">
          <CarSummary v={v} />
          <section className="card stack">
            <h2 className="h3">Prefer to talk now?</h2>
            <ContactButtons />
          </section>
        </div>
      </div>
    </div>
  );
}
