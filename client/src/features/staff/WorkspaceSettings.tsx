import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, ErrorState, Loading, Modal, SelectInput, TextInput, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { money, toCents } from '../../lib/format';
import { ReauthField, WsHead } from './shared';

interface Settings {
  businessName: string; supportEmail: string; supportPhone: string; currency: 'PHP'; timeZone: string;
  address: string; directions: string; hours: string; facebookUrl: string; messengerUrl: string;
  security: { requireMfa: true; revokeSessionsOnRoleChange: boolean; reauthForRoleEdits: boolean; idleTimeoutMinutes: number; maxSessionHours: number };
  communications: { applicationStatus: boolean; tradeInOffers: boolean; documentRequests: boolean; deliveryReminders: boolean; replyTo: string };
  appraisal: { defaultOfferValidityDays: number; secondReviewThresholdCents: number; requireSecondReview: boolean };
  version: number;
}

export function WorkspaceSettings() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['staff', 'settings'], queryFn: () => api.get<{ settings: Settings }>('/staff/settings').then((r) => r.settings) });
  const [s, setS] = useState<Settings | null>(null);
  const [threshold, setThreshold] = useState('');
  const [reauthOpen, setReauthOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (q.data) {
      setS(q.data);
      setThreshold(String(q.data.appraisal.secondReviewThresholdCents / 100));
    }
  }, [q.data]);

  if (q.isLoading || !s) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} retry={q.refetch} />;
  const original = q.data!;
  const next: Settings = { ...s, appraisal: { ...s.appraisal, secondReviewThresholdCents: toCents(threshold) } };
  const policyChanged = JSON.stringify(original.security) !== JSON.stringify(next.security) || JSON.stringify(original.appraisal) !== JSON.stringify(next.appraisal);
  const dirty = JSON.stringify({ ...original, version: 0 }) !== JSON.stringify({ ...next, version: 0 });

  async function save(mfaCode?: string) {
    setBusy(true);
    setError(null);
    try {
      const { version, ...settings } = next;
      const r = await api.put<{ settings: Settings }>('/staff/settings', { settings, version, mfaCode });
      qc.setQueryData(['staff', 'settings'], r.settings);
      setReauthOpen(false);
      setCode('');
      toast('Settings saved');
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'reauth_required') setReauthOpen(true);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const upd = <K extends keyof Settings>(k: K, patch: Partial<Settings[K]>) => setS({ ...s, [k]: { ...(s[k] as object), ...patch } });

  return (
    <>
      <WsHead title="Workspace settings" sub="Changes are audited. Security updates ask you to verify your identity again." actions={<Button disabled={!dirty} loading={busy && !reauthOpen} onClick={() => (policyChanged ? setReauthOpen(true) : save())}>Save settings</Button>} />
      {error && !reauthOpen && <div className="alert error" style={{ marginBottom: 16 }}>{error}</div>}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          <section className="card stack">
            <h2 className="h2">Business profile</h2>
            <TextInput label="Business name" value={s.businessName} onChange={(e) => setS({ ...s, businessName: e.target.value })} />
            <TextInput label="Support email" type="email" value={s.supportEmail} onChange={(e) => setS({ ...s, supportEmail: e.target.value })} />
            <TextInput label="Support phone" value={s.supportPhone} onChange={(e) => setS({ ...s, supportPhone: e.target.value })} />
            <TextInput label="Showroom address" value={s.address} onChange={(e) => setS({ ...s, address: e.target.value })} hint="Shown in the footer and on the Location page, and used for the map." />
            <TextInput label="Directions" value={s.directions} onChange={(e) => setS({ ...s, directions: e.target.value })} />
            <TextInput label="Opening hours" value={s.hours} onChange={(e) => setS({ ...s, hours: e.target.value })} placeholder="Open 24/7" />
            <TextInput label="Facebook page link" value={s.facebookUrl} onChange={(e) => setS({ ...s, facebookUrl: e.target.value })} placeholder="https://www.facebook.com/F2Acars" />
            <TextInput label="Messenger link" value={s.messengerUrl} onChange={(e) => setS({ ...s, messengerUrl: e.target.value })} placeholder="https://m.me/F2Acars" hint="Used by the “Message us on Messenger” buttons." />
            <div className="grid-2">
              <SelectInput label="Currency" value="PHP" disabled options={[{ value: 'PHP', label: 'Philippine peso (₱)' }]} />
              <SelectInput label="Time zone" value={s.timeZone} onChange={(e) => setS({ ...s, timeZone: e.target.value })} options={[['Asia/Manila', 'Philippine Time (UTC+8)']].map(([value, label]) => ({ value, label }))} />
            </div>
          </section>
          <section className="card stack">
            <h2 className="h2">Appraisal & offer policies</h2>
            <SelectInput label="Default offer validity" value={String(s.appraisal.defaultOfferValidityDays)} onChange={(e) => upd('appraisal', { defaultOfferValidityDays: Number(e.target.value) })} options={[3, 5, 7, 10, 14].map((d) => ({ value: String(d), label: `${d} days` }))} />
            <TextInput label="Second-review threshold (₱)" inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} hint={`Offers at or above ${money(toCents(threshold) || 0)} need a second reviewer.`} />
            <Checkbox checked={s.appraisal.requireSecondReview} onChange={(v) => upd('appraisal', { requireSecondReview: v })}>Require another reviewer above threshold</Checkbox>
            <p className="xs muted">A reviewer cannot approve their own escalation. Policy changes affect new offers, not existing accepted terms.</p>
          </section>
        </div>
        <div className="stack">
          <section className="card stack">
            <h2 className="h2">Staff security</h2>
            <Checkbox checked disabled onChange={() => undefined}>Require MFA for every staff account</Checkbox>
            <Checkbox checked={s.security.revokeSessionsOnRoleChange} onChange={(v) => upd('security', { revokeSessionsOnRoleChange: v })}>Revoke sessions after a role change</Checkbox>
            <Checkbox checked={s.security.reauthForRoleEdits} onChange={(v) => upd('security', { reauthForRoleEdits: v })}>Require re-authentication for role edits</Checkbox>
            <div className="grid-2">
              <SelectInput label="Staff idle timeout" value={String(s.security.idleTimeoutMinutes)} onChange={(e) => upd('security', { idleTimeoutMinutes: Number(e.target.value) })} options={[10, 15, 30, 60].map((m) => ({ value: String(m), label: `${m} minutes` }))} />
              <SelectInput label="Maximum staff session" value={String(s.security.maxSessionHours)} onChange={(e) => upd('security', { maxSessionHours: Number(e.target.value) })} options={[4, 8, 12].map((h) => ({ value: String(h), label: `${h} hours` }))} />
            </div>
            <p className="xs muted">Customers cannot access staff routes or APIs, regardless of these session settings.</p>
          </section>
          <section className="card stack">
            <h2 className="h2">Customer communications</h2>
            <Checkbox checked={s.communications.applicationStatus} onChange={(v) => upd('communications', { applicationStatus: v })}>Application status updates</Checkbox>
            <Checkbox checked={s.communications.tradeInOffers} onChange={(v) => upd('communications', { tradeInOffers: v })}>Trade-in offer notifications</Checkbox>
            <Checkbox checked={s.communications.documentRequests} onChange={(v) => upd('communications', { documentRequests: v })}>Document requests</Checkbox>
            <Checkbox checked={s.communications.deliveryReminders} onChange={(v) => upd('communications', { deliveryReminders: v })}>Delivery reminders</Checkbox>
            <TextInput label="Default reply-to" type="email" value={s.communications.replyTo} onChange={(e) => upd('communications', { replyTo: e.target.value })} />
            <p className="xs muted">Marketing preferences are controlled by each customer and never override essential transaction notices.</p>
          </section>
        </div>
      </div>
      <p className="xs muted" style={{ marginTop: 16 }}>Changes are audited. Security-policy updates require you to verify your identity again.</p>

      <Modal open={reauthOpen} onClose={() => { setReauthOpen(false); setError(null); }} eyebrow="Security policy" title="Verify to apply policy changes.">
        <p className="small silver">You changed staff security or appraisal policy. Enter a current authenticator code.</p>
        <ReauthField value={code} onChange={setCode} error={error ?? undefined} />
        <Button block loading={busy} disabled={code.length !== 6} onClick={() => save(code)}>Verify & save</Button>
        <Button variant="secondary" block onClick={() => setReauthOpen(false)}>Cancel</Button>
      </Modal>
    </>
  );
}
