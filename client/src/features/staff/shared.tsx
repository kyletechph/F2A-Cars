import type { ReactNode } from 'react';
import { TextInput } from '../../components/ui';

export function WsHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="ws-head">
      <div>
        <h1 className="h1">{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="card stat">
      <span className="small silver">{label}</span>
      <span className="value mono">{value}</span>
      {note && <span className="xs silver">{note}</span>}
    </div>
  );
}

/** Step-up verification field used by consequential actions. */
export function ReauthField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <TextInput
      label="Authenticator code"
      hint="Verify your identity to apply this change."
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      error={error}
    />
  );
}

export const Footnote = ({ children }: { children: ReactNode }) => <p className="xs muted" style={{ marginTop: 16 }}>{children}</p>;
