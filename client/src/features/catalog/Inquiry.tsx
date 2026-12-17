import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { BackLink, Button, ButtonLink, ErrorState, Loading, SelectInput, TextArea, TextInput } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { dateTime, money } from '../../lib/format';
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
        <div className="empty" style={{ padding: 0 }}><div className="icon" style={{ background: 'var(--red)', color: '#fff' }}><Icon.Check /></div></div>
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
    <div className="container narrow" style={{ paddingBottom: 48 }}>
      <div style={{ padding: '16px 0' }}><BackLink to={`/cars/${v.stockId}`}>Back to car</BackLink></div>
      <div className="stack-lg">
        <div className="stack-sm">
          <h1 className="h1">Ask us anything.</h1>
          <p className="silver">A real person replies, usually within a few hours.</p>
        </div>
        <div className="card card-tight row">
          <img src={v.photos[0]} alt="" style={{ width: 96, borderRadius: 8, aspectRatio: '3/2', objectFit: 'cover' }} />
          <div className="grow"><strong>{v.title}</strong><p className="small silver">{v.trim} · {money(v.priceCents)}</p></div>
        </div>
        <form className="stack" onSubmit={submit} noValidate>
          {errors.form && <div className="alert error">{errors.form}</div>}
          <SelectInput label="What can we help with?" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} options={TOPICS} />
          <TextInput label="Full name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} required />
          <TextInput label="Email" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} required />
          <TextInput label="Mobile number (optional)" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <TextArea label="Message (optional)" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} maxLength={2000} />
          <fieldset className="stack-sm" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label" style={{ marginBottom: 8 }}>Best way to reach you</legend>
            <div className="segmented" role="group">
              {['email', 'phone', 'text'].map((c) => (
                <button type="button" key={c} aria-pressed={form.contactPreference === c} onClick={() => setForm({ ...form, contactPreference: c })}>{c[0].toUpperCase() + c.slice(1)}</button>
              ))}
            </div>
          </fieldset>
          <div className="action-bar"><Button type="submit" block loading={busy}>Send inquiry</Button></div>
          <p className="xs muted">We use your details only to answer this inquiry.</p>
        </form>
      </div>
    </div>
  );
}
