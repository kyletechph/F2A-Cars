import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button, ButtonLink, Logo } from '../../components/ui';

/** 403 · Restricted workspace. Shown to customers who reach a staff URL. No staff content or data is rendered. */
export function RestrictedWorkspace() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="auth-shell">
      <div className="auth-card stack-lg">
        <Logo />
        <div className="card stack">
          <span className="badge" style={{ alignSelf: 'flex-start' }}>403 · Restricted workspace</span>
          <h1 className="h2">This space is for staff.</h1>
          <p className="silver">You’re signed in as a customer. Your vehicles and applications are safe in My Garage.</p>
          <ButtonLink to="/garage" block>Go to My Garage</ButtonLink>
          <Button variant="secondary" block onClick={async () => { await signOut(); navigate('/sign-in?next=%2Fstaff'); }}>Switch account</Button>
          <p className="xs muted">Need access? Contact your administrator.</p>
        </div>
      </div>
    </div>
  );
}

export function NoPermission() {
  return (
    <div className="card stack" style={{ maxWidth: 520 }}>
      <span className="badge" style={{ alignSelf: 'flex-start' }}>Not included in your role</span>
      <h1 className="h2">This tool belongs to another role.</h1>
      <p className="silver">Your account can’t open this area. If your work needs it, ask an administrator to review your access.</p>
      <ButtonLink to="/staff" variant="secondary">Back to overview</ButtonLink>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="container section">
      <div className="card stack narrow" style={{ margin: '0 auto' }}>
        <span className="badge" style={{ alignSelf: 'flex-start' }}>404</span>
        <h1 className="h2">We couldn’t find that road.</h1>
        <p className="silver">The page may have moved, or the car may have found its new owner.</p>
        <div className="row wrap">
          <ButtonLink to="/inventory">Browse inventory</ButtonLink>
          <ButtonLink to="/" variant="secondary">Home</ButtonLink>
        </div>
      </div>
    </div>
  );
}
