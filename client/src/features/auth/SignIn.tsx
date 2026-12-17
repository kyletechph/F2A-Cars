import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../../auth/AuthContext';
import { Button, Logo, TextInput } from '../../components/ui';
import { ApiError } from '../../lib/api';

function safeNext(search: string, isStaff: boolean) {
  const next = new URLSearchParams(search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//')) return null;
  return isStaff === next.startsWith('/staff') ? next : null;
}

export function SignIn() {
  const { signIn, stage, pendingEmail } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const [email, setEmail] = useState(pendingEmail ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  if (stage === 'mfa_pending') return <MfaStep />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await signIn(email.trim(), password);
      if (res.next === 'done' && res.user) navigate(safeNext(loc.search, false) ?? homeFor(res.user), { replace: true });
    } catch (err) {
      // Preserve the email; clear the password.
      setPassword('');
      setError(err as ApiError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card stack-lg">
        <Link to="/"><Logo /></Link>
        {error?.code === 'sign_in_failed' ? (
          <div className="card stack">
            <span className="badge" style={{ alignSelf: 'flex-start' }}>Sign-in not completed</span>
            <h1 className="h2">Let’s try that again.</h1>
            <p className="silver">{error.message}</p>
            <form className="stack" onSubmit={submit}>
              <TextInput label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <TextInput label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
              <Button type="submit" block loading={busy}>Try again</Button>
              <Link to={`/forgot-password?email=${encodeURIComponent(email)}`} className="btn btn-secondary btn-block">Reset password</Link>
            </form>
          </div>
        ) : (
          <div className="card stack">
            <h1 className="h1">Welcome back.</h1>
            <p className="silver">Sign in to your garage, or to the staff workspace with your work email.</p>
            {error && <div className="alert error" role="alert">{error.message}</div>}
            <form className="stack" onSubmit={submit}>
              <TextInput label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <TextInput label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <div className="row-between small">
                <Link to="/forgot-password" className="link">Forgot password?</Link>
              </div>
              <Button type="submit" block loading={busy}>Continue</Button>
            </form>
            <p className="small silver">New to F2A? <Link to="/create-account" className="link">Create an account</Link></p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Staff · Step 2 of 2. The workspace session only starts after this succeeds. */
function MfaStep() {
  const { verifyMfa, signOut, pendingEmail } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const setDigit = (i: number, v: string) => {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 1) {
      // Pasted a whole code.
      const next = clean.slice(0, 6).split('');
      setDigits([...next, ...Array(6 - next.length).fill('')]);
      refs.current[Math.min(next.length, 5)]?.focus();
      return;
    }
    const next = [...digits];
    next[i] = clean;
    setDigits(next);
    if (clean && i < 5) refs.current[i + 1]?.focus();
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await verifyMfa(digits.join(''));
      navigate(safeNext(loc.search, true) ?? homeFor(user), { replace: true });
    } catch (err) {
      setError((err as ApiError).message);
      setDigits(['', '', '', '', '', '']);
      refs.current[0]?.focus();
      if ((err as ApiError).status === 429 || (err as ApiError).status === 401 && (err as ApiError).code === 'unauthorized') await signOut();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card stack-lg">
        <Logo />
        <form className="card stack" onSubmit={submit}>
          <span className="badge" style={{ alignSelf: 'flex-start' }}>Staff · Step 2 of 2</span>
          <h1 className="h2">One more check.</h1>
          <p className="silver">Enter the 6-digit code from your authenticator app to enter the staff workspace.</p>
          {pendingEmail && <p className="small muted">Signing in as {pendingEmail}</p>}
          <fieldset className="otp" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="sr-only">Authentication code</legend>
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => { refs.current[i] = el; }}
                className="input"
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                aria-label={`Digit ${i + 1}`}
                value={d}
                autoFocus={i === 0}
                onChange={(e) => setDigit(i, e.target.value)}
                onKeyDown={(e) => e.key === 'Backspace' && !d && i > 0 && refs.current[i - 1]?.focus()}
              />
            ))}
          </fieldset>
          {error && <div className="alert error" role="alert">{error}</div>}
          <Button type="submit" block loading={busy} disabled={digits.join('').length !== 6}>Verify & continue</Button>
          <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => signOut()}>Back to sign in</button>
          <p className="xs muted">Rate-limited · Session starts only after verification.</p>
        </form>
      </div>
    </div>
  );
}
