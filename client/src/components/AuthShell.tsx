import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLang } from '../lib/i18n';
import { Logo } from './ui';

/** Sign-in and account screens: the form beside a photo on desktop, the form alone on phones. */
export function AuthShell({ children, photo = 'honda-civic-1' }: { children: ReactNode; photo?: 'volvo-xc60-1' | 'honda-civic-1' | 'bmw-330i-1' }) {
  const { t } = useLang();
  return (
    <div className="auth-shell">
      <div className="auth-photo" style={{ '--photo': `url(/vehicles/${photo}.jpg)` } as React.CSSProperties}>
        <p className="h1" style={{ fontWeight: 700, lineHeight: 1.15 }}>{t('footer.tagline')}</p>
        <p className="lead">{t('home.badge')}</p>
      </div>
      <main className="auth-form">
        <Link to="/"><Logo /></Link>
        {children}
      </main>
    </div>
  );
}
