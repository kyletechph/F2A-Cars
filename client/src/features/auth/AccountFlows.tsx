import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { useAuth } from '../../auth/AuthContext';
import { Button, ButtonLink, Checkbox, Loading, Logo, TextInput } from '../../components/ui';
import { api, ApiError } from '../../lib/api';

const passwordHint = 'At least 10 characters. A short phrase works well.';

export function CreateAccount() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', marketingOptIn: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      await register(form);
      navigate('/garage', { replace: true });
    } catch (err) {
      const apiErr = err as ApiError;
      setErrors(apiErr.fieldErrors());
      setError(apiErr.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card stack-lg">
        <Link to="/"><Logo /></Link>
        <form className="card stack" onSubmit={submit} noValidate>
          <h1 className="h1">Your garage starts here.</h1>
          <p className="silver">Save cars, apply, and follow every step in one place.</p>
          {error && <div className="alert error" role="alert">{error}{error.includes('already exists') && <> <Link className="link" to={`/sign-in`}>Sign in</Link></>}</div>}
          <div className="grid-2">
            <TextInput label="First name" autoComplete="given-name" value={form.firstName} onChange={set('firstName')} error={errors.firstName} required />
            <TextInput label="Last name" autoComplete="family-name" value={form.lastName} onChange={set('lastName')} error={errors.lastName} required />
          </div>
          <TextInput label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} required />
          <TextInput label="Password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password} hint={passwordHint} required />
          <Checkbox checked={form.marketingOptIn} onChange={(v) => setForm({ ...form, marketingOptIn: v })}>Send me new arrivals and offers. You can change this anytime.</Checkbox>
          <Button type="submit" block loading={busy}>Create account</Button>
          <p className="small silver">Already have an account? <Link to="/sign-in" className="link">Sign in</Link></p>
        </form>
      </div>
    </div>
  );
}

export function ForgotPassword() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [sent, setSent] = useState<{ devToken?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setSent(await api.post<{ devToken?: string }>('/auth/password/forgot', { email }));
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card stack-lg">
        <Link to="/"><Logo /></Link>
        {sent ? (
          <div className="card stack">
            <span className="badge ok dot" style={{ alignSelf: 'flex-start' }}>Check your inbox</span>
            <h1 className="h2">If there’s an account, a link is on its way.</h1>
            <p className="silver">We sent reset instructions to {email} if it matches an account. The link works for 30 minutes.</p>
            {sent.devToken && (
              <div className="alert warn small">Development mode: email isn’t connected. <Link className="link" to={`/reset-password?token=${sent.devToken}`}>Open the reset link</Link></div>
            )}
            <ButtonLink to="/sign-in" variant="secondary" block>Back to sign in</ButtonLink>
          </div>
        ) : (
          <form className="card stack" onSubmit={submit}>
            <h1 className="h2">Reset your password.</h1>
            <p className="silver">Enter your email and we’ll send a secure link.</p>
            {error && <div className="alert error">{error}</div>}
            <TextInput label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <Button type="submit" block loading={busy}>Send reset link</Button>
            <Link to="/sign-in" className="link small">Back to sign in</Link>
          </form>
        )}
      </div>
    </div>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/password/reset', { token, password });
      setDone(true);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card stack-lg">
        <Link to="/"><Logo /></Link>
        {done ? (
          <div className="card stack">
            <span className="badge ok dot" style={{ alignSelf: 'flex-start' }}>Password updated</span>
            <h1 className="h2">You’re all set.</h1>
            <p className="silver">For your security, every device was signed out. Sign in with your new password.</p>
            <ButtonLink to="/sign-in" block>Sign in</ButtonLink>
          </div>
        ) : (
          <form className="card stack" onSubmit={submit}>
            <h1 className="h2">Choose a new password.</h1>
            {!token && <div className="alert error">This link is missing its token. Request a new one.</div>}
            {error && <div className="alert error">{error} <Link className="link" to="/forgot-password">Request a new link</Link></div>}
            <TextInput label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint={passwordHint} required minLength={10} />
            <Button type="submit" block loading={busy} disabled={!token}>Update password</Button>
          </form>
        )}
      </div>
    </div>
  );
}

/** Staff invitation: set a password, enrol an authenticator, verify. Only then does a workspace session exist. */
export function AcceptInvite() {
  const { token = '' } = useParams();
  const { verifyMfa, refresh } = useAuth();
  const navigate = useNavigate();
  const invite = useQuery({ queryKey: ['invite', token], queryFn: () => api.get<{ email: string; firstName: string; roleLabel: string; expiresAt: string }>(`/auth/invitations/${token}`), retry: false });
  const [password, setPassword] = useState('');
  const [enrol, setEnrol] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [qr, setQr] = useState<string>('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (enrol) QRCode.toDataURL(enrol.otpauthUri, { margin: 1, width: 200, color: { dark: '#080808', light: '#f2f2f2' } }).then(setQr);
  }, [enrol]);

  if (invite.isLoading) return <Loading />;
  if (invite.isError)
    return (
      <div className="auth-shell"><div className="auth-card card stack">
        <span className="badge danger dot" style={{ alignSelf: 'flex-start' }}>Invitation unavailable</span>
        <h1 className="h2">This invitation can’t be used.</h1>
        <p className="silver">{(invite.error as ApiError).message}</p>
      </div></div>
    );

  async function setPw(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setEnrol(await api.post(`/auth/invitations/${token}/accept`, { password }));
      await refresh();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await verifyMfa(code.trim());
      navigate('/staff', { replace: true });
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card stack-lg">
        <Logo />
        {!enrol ? (
          <form className="card stack" onSubmit={setPw}>
            <span className="badge" style={{ alignSelf: 'flex-start' }}>Staff invitation · Step 1 of 2</span>
            <h1 className="h2">Welcome, {invite.data!.firstName}.</h1>
            <p className="silver">You’ve been invited to join as <strong>{invite.data!.roleLabel}</strong>. Set a password for {invite.data!.email}.</p>
            {error && <div className="alert error">{error}</div>}
            <TextInput label="Password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint={passwordHint} required minLength={10} />
            <Button type="submit" block loading={busy}>Continue to two-step verification</Button>
          </form>
        ) : (
          <form className="card stack" onSubmit={verify}>
            <span className="badge" style={{ alignSelf: 'flex-start' }}>Staff invitation · Step 2 of 2</span>
            <h1 className="h2">Add your authenticator.</h1>
            <p className="silver">Scan this code with your authenticator app, then enter the 6-digit code it shows.</p>
            {qr && <img src={qr} alt="Authenticator setup QR code" width={200} height={200} style={{ borderRadius: 8, alignSelf: 'center' }} />}
            <details className="small"><summary className="link">Can’t scan? Enter the key manually</summary><code className="mono" style={{ wordBreak: 'break-all' }}>{enrol.secret}</code></details>
            {error && <div className="alert error">{error}</div>}
            <TextInput label="6-digit code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} required />
            <Button type="submit" block loading={busy} disabled={code.length !== 6}>Verify & enter workspace</Button>
          </form>
        )}
      </div>
    </div>
  );
}
