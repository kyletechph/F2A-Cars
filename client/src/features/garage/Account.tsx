import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Button, Checkbox, ErrorState, Loading, TextInput, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { ago, date } from '../../lib/format';
import type { Address } from '../../lib/types';

interface Profile { email: string; firstName: string; lastName: string; phone: string | null; address: Address | null; marketingOptIn: boolean; memberSince: string }

export function Account() {
  const { signOut, refresh } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api.get<Profile>('/me/profile') });
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api.get<{ items: { id: string; device: string; lastSeenAt: string; current: boolean }[] }>('/me/sessions') });
  const [form, setForm] = useState<Profile | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => {
    if (profile.data) setForm(profile.data);
  }, [profile.data]);

  const save = useMutation({
    mutationFn: (p: Profile) => api.patch('/me/profile', { firstName: p.firstName, lastName: p.lastName, phone: p.phone || null, address: p.address?.line1 ? p.address : null, marketingOptIn: p.marketingOptIn }),
    onSuccess: () => {
      toast('Profile saved');
      qc.invalidateQueries({ queryKey: ['profile'] });
      refresh();
    },
    onError: (e: ApiError) => setErrors(e.fieldErrors()),
  });
  const changePw = useMutation({
    mutationFn: () => api.post('/me/password', pw),
    onSuccess: () => {
      setPw({ currentPassword: '', newPassword: '' });
      toast('Password updated. Other devices were signed out.');
      qc.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (e: ApiError) => setPwError(e.message),
  });
  const revokeOthers = useMutation({ mutationFn: () => api.post<{ revoked: number }>('/me/sessions/revoke-others'), onSuccess: (r) => { toast(`Signed out ${r.revoked} other device${r.revoked === 1 ? '' : 's'}`); qc.invalidateQueries({ queryKey: ['sessions'] }); } });

  if (profile.isLoading || !form) return <Loading />;
  if (profile.isError) return <ErrorState error={profile.error} retry={profile.refetch} />;
  const addr = form.address ?? { line1: '', city: '', state: '', zip: '' };
  const setAddr = (patch: Partial<Address>) => setForm({ ...form, address: { ...addr, ...patch } });

  return (
    <div className="container page" style={{ paddingTop: 32 }}>
      <div className="page-title">
        <h1 className="h1">Account settings</h1>
        <p>Member since {date(form.memberSince, { month: 'long', year: 'numeric' })}</p>
      </div>

      <div className="split">
      <div className="split-main">
      <form className="card stack" onSubmit={(e: FormEvent) => { e.preventDefault(); setErrors({}); save.mutate(form); }}>
        <h2 className="h3">Your details</h2>
        <div className="grid-2">
          <TextInput label="First name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} error={errors.firstName} />
          <TextInput label="Last name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} error={errors.lastName} />
        </div>
        <TextInput label="Email" value={form.email} disabled hint="Contact support to change the email on your account." />
        <TextInput label="Mobile number" type="tel" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <TextInput label="Home address" value={addr.line1} onChange={(e) => setAddr({ line1: e.target.value })} error={errors['address.line1']} />
        <div className="grid-2">
          <TextInput label="City" value={addr.city} onChange={(e) => setAddr({ city: e.target.value })} error={errors['address.city']} />
          <TextInput label="ZIP code" inputMode="numeric" value={addr.zip} onChange={(e) => setAddr({ zip: e.target.value })} error={errors['address.zip']} />
        </div>
        <Checkbox checked={form.marketingOptIn} onChange={(v) => setForm({ ...form, marketingOptIn: v })}>Send me new arrivals and offers</Checkbox>
        <p className="xs muted">Essential notices about your applications, documents and delivery are always sent.</p>
        <Button type="submit" loading={save.isPending} style={{ alignSelf: 'flex-start' }}>Save details</Button>
      </form>

      </div>
      <div className="split-side">
      <form className="card stack" onSubmit={(e: FormEvent) => { e.preventDefault(); setPwError(null); changePw.mutate(); }}>
        <h2 className="h3">Security & privacy</h2>
        {pwError && <div className="alert error">{pwError}</div>}
        <TextInput label="Current password" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
        <TextInput label="New password" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} hint="At least 10 characters." />
        <Button type="submit" variant="secondary" loading={changePw.isPending} disabled={!pw.currentPassword || pw.newPassword.length < 10}>Update password</Button>
      </form>

      <section className="card stack">
        <h2 className="h3">Signed-in devices</h2>
        {sessions.data?.items.map((s) => (
          <div key={s.id} className="row-between small">
            <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.device?.split(')')[0]?.split('(')[1] ?? 'Browser'}</span>
            <span className="muted">{s.current ? 'This device' : ago(s.lastSeenAt)}</span>
          </div>
        ))}
        {(sessions.data?.items.length ?? 0) > 1 && <Button variant="quiet" loading={revokeOthers.isPending} onClick={() => revokeOthers.mutate()}>Sign out other devices</Button>}
        <Button variant="quiet" onClick={async () => { await signOut(); navigate('/'); }}>Sign out</Button>
      </section>
      </div>
      </div>
    </div>
  );
}
