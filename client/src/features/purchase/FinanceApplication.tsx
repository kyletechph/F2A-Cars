import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { BackLink, Button, Checkbox, ErrorState, Loading, SelectInput, Steps, TextInput, useToast } from '../../components/ui';
import { Icon } from '../../components/icons';
import { api, ApiError } from '../../lib/api';
import { toCents } from '../../lib/format';
import type { Address } from '../../lib/types';
import { BUY_STEPS, costRows, EMPLOYMENT, useApplication, VehicleSummary } from './shared';

export function FinanceApplication() {
  const { ref = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const app = useApplication(ref);
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api.get<{ phone: string | null; address: Address | null }>('/me/profile') });
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '', line1: '', city: '', zip: '', employmentStatus: 'employed_full_time', annualIncome: '', monthlyHousing: '' });
  const [confirm, setConfirm] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready || !app.data || !profile.data || !user) return;
    const a = app.data.details.applicant ?? {};
    const addr = a.address ?? profile.data.address ?? {};
    setF({
      firstName: a.firstName ?? user.firstName,
      lastName: a.lastName ?? user.lastName,
      email: a.email ?? user.email,
      phone: a.phone ?? profile.data.phone ?? '',
      line1: addr.line1 ?? '',
      city: addr.city ?? '',
      zip: addr.zip ?? '',
      employmentStatus: a.employmentStatus ?? 'employed_full_time',
      annualIncome: a.annualIncomeCents ? String(a.annualIncomeCents / 100) : '',
      monthlyHousing: a.monthlyHousingCents ? String(a.monthlyHousingCents / 100) : '',
    });
    setReady(true);
  }, [app.data, profile.data, user, ready]);

  const finance = app.data?.paymentMethod === 'finance';
  const payload = () => ({
    applicant: {
      firstName: f.firstName,
      lastName: f.lastName,
      email: f.email,
      phone: f.phone,
      address: { line1: f.line1, city: f.city, zip: f.zip },
      ...(finance ? { employmentStatus: f.employmentStatus, annualIncomeCents: f.annualIncome ? toCents(f.annualIncome) : undefined, monthlyHousingCents: f.monthlyHousing ? toCents(f.monthlyHousing) : undefined } : {}),
    },
  });

  const save = useMutation({
    mutationFn: () => api.patch(`/me/applications/${ref}`, payload()),
    onError: (e: ApiError) => setErrors(e.fieldErrors()),
  });

  if (app.isLoading || !ready) return <Loading />;
  if (app.isError) return <div className="container section"><ErrorState error={app.error} /></div>;
  if (app.data!.status !== 'draft') return <Navigate to={`/garage/applications/${ref}`} replace />;

  const err = (k: string) => errors[`applicant.${k}`];
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function next(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    try {
      await save.mutateAsync();
      qc.invalidateQueries({ queryKey: ['application', ref] });
      navigate(`/garage/applications/${ref}/review`);
    } catch {
      /* field errors shown */
    }
  }

  return (
    <div className="container page">
      <BackLink to={`/buy/${app.data!.vehicle?.stockId}`}>Back</BackLink>
      <Steps steps={BUY_STEPS} current={1} />
      <div className="page-title">
        <h1 className="h1">A few details.</h1>
        <p>Your information is shared securely for review.</p>
      </div>
      <form className="split" onSubmit={next} noValidate>
        <div className="split-main">
        <section className="card stack">
          <h2 className="h3">Your details</h2>
          <div className="grid-2">
            <TextInput label="First name" autoComplete="given-name" value={f.firstName} onChange={set('firstName')} error={err('firstName')} />
            <TextInput label="Last name" autoComplete="family-name" value={f.lastName} onChange={set('lastName')} error={err('lastName')} />
          </div>
          <TextInput label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={err('email')} />
          <TextInput label="Mobile number" type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} error={err('phone')} />
          <TextInput label="Home address" autoComplete="street-address" value={f.line1} onChange={set('line1')} error={err('address.line1')} />
          <div className="grid-2">
            <TextInput label="City" autoComplete="address-level2" value={f.city} onChange={set('city')} error={err('address.city')} />
            <TextInput label="ZIP code" inputMode="numeric" autoComplete="postal-code" value={f.zip} onChange={set('zip')} error={err('address.zip')} />
          </div>
        </section>

        {finance && (
          <section className="card stack">
            <h2 className="h3">Employment & housing</h2>
            <SelectInput label="Employment status" value={f.employmentStatus} onChange={set('employmentStatus')} options={EMPLOYMENT} />
            <div className="grid-2">
              <TextInput label="Annual income" inputMode="decimal" placeholder="₱600,000" value={f.annualIncome} onChange={set('annualIncome')} error={err('annualIncomeCents')} />
              <TextInput label="Monthly housing" inputMode="decimal" placeholder="₱15,000" value={f.monthlyHousing} onChange={set('monthlyHousing')} error={err('monthlyHousingCents')} />
            </div>
            <div className="row small silver" style={{ alignItems: 'flex-start' }}>
              <Icon.Shield size={20} style={{ color: 'var(--ok)', flexShrink: 0 }} />
              <div><strong>You stay in control.</strong><br />Review the lender disclosures before authorizing a credit inquiry. Additional identity details are collected securely if needed.</div>
            </div>
          </section>
        )}

        </div>
        <div className="split-side">
        <VehicleSummary app={app.data!} rows={costRows(app.data!)} />
        <Checkbox checked={confirm} onChange={setConfirm}>I confirm these details are accurate.</Checkbox>
        <div className="stack-sm">
          <Button type="submit" block disabled={!confirm} loading={save.isPending}>Review application</Button>
          <Button type="button" variant="quiet" block onClick={async () => { await save.mutateAsync().catch(() => undefined); toast('Saved. Finish anytime from My Garage.'); navigate('/garage'); }}>Save and finish later</Button>
        </div>
        </div>
      </form>
    </div>
  );
}
