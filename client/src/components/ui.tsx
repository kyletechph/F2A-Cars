import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './icons';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand">
      <img src="/f2a-logo.png" alt="" width={48} height={48} />
      {!compact && (
        <span className="word">
          <strong>F2A</strong>
          <span>QUALITY CARS</span>
        </span>
      )}
      <span className="sr-only">F2A Quality Cars</span>
    </span>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' | 'ghost' | 'danger'; loading?: boolean; block?: boolean; size?: 'sm' };
export function Button({ variant = 'primary', loading, block, size, className = '', children, disabled, ...rest }: BtnProps) {
  return (
    <button className={`btn btn-${variant} ${block ? 'btn-block' : ''} ${size === 'sm' ? 'btn-sm' : ''} ${className}`} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading && <span className="spinner" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({ to, variant = 'primary', block, size, children, className = '' }: { to: string; variant?: BtnProps['variant']; block?: boolean; size?: 'sm'; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={`btn btn-${variant} ${block ? 'btn-block' : ''} ${size === 'sm' ? 'btn-sm' : ''} ${className}`}>
      {children}
    </Link>
  );
}

interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  success?: ReactNode;
  children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}
export function Field({ label, hint, error, success, children }: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error ? <span className="error" id={`${id}-err`} role="alert">{error}</span> : success ? <span className="success">{success}</span> : hint ? <span className="hint" id={`${id}-hint`}>{hint}</span> : null}
    </div>
  );
}

export const TextInput = (p: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: ReactNode; error?: string; success?: ReactNode }) => {
  const { label, hint, error, success, ...rest } = p;
  return <Field label={label} hint={hint} error={error} success={success}>{(a) => <input className="input" {...a} {...rest} />}</Field>;
};

export const SelectInput = (p: SelectHTMLAttributes<HTMLSelectElement> & { label: ReactNode; hint?: ReactNode; error?: string; options: { value: string; label: string }[] }) => {
  const { label, hint, error, options, ...rest } = p;
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => (
        <select className="select" {...a} {...rest}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
};

export const TextArea = (p: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: ReactNode; hint?: ReactNode; error?: string }) => {
  const { label, hint, error, ...rest } = p;
  return <Field label={label} hint={hint} error={error}>{(a) => <textarea className="textarea" {...a} {...rest} />}</Field>;
};

export function Checkbox({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

const STATUS_TONE: Record<string, string> = {
  live: 'ok', verified: 'ok', active: 'ok', approved: 'ok', offer_sent: 'ok', accepted: 'ok', completed: 'ok', delivery_scheduled: 'ok', success: 'ok',
  in_review: 'warn', inspection: 'warn', pending_review: 'warn', scanning: 'warn', documents_needed: 'warn', info_requested: 'warn', pending_second_review: 'warn', invited: 'warn', reserved: 'warn', requested: 'warn',
  rejected: 'danger', declined: 'danger', suspended: 'danger', cancelled: 'danger', customer_declined: 'danger', expired: 'danger', denied: 'danger', failure: 'danger',
};
const STATUS_LABEL: Record<string, string> = {
  live: 'Published', draft: 'Draft', inspection: 'In inspection', reserved: 'Reserved', sold: 'Sold', archived: 'Archived',
  verified: 'Verified', pending_review: 'Received', scanning: 'Scanning', requested: 'Needed', rejected: 'Needs another upload', not_ready: 'Not ready',
  active: 'Active', invited: 'Invited', suspended: 'Suspended', success: 'Success', denied: 'Denied', failure: 'Failed',
};
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <span className={`badge dot ${STATUS_TONE[status] ?? ''}`}>{label ?? STATUS_LABEL[status] ?? status.replace(/_/g, ' ')}</span>;
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="icon">{icon ?? <Icon.Info />}</div>
      <h3 className="h3">{title}</h3>
      {children && <p className="silver small" style={{ maxWidth: 360 }}>{children}</p>}
      {action}
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="row" style={{ justifyContent: 'center', padding: 48 }} role="status">
      <span className="spinner" />
      <span className="muted small">{label}…</span>
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  return (
    <Empty title="We couldn’t load this." action={retry && <Button variant="secondary" onClick={retry}>Try again</Button>}>
      {message}
    </Empty>
  );
}

export function Modal({ open, onClose, title, eyebrow, children, labelledBy }: { open: boolean; onClose: () => void; title: string; eyebrow?: string; children: ReactNode; labelledBy?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal stack" role="dialog" aria-modal="true" aria-labelledby={labelledBy ?? id} ref={ref}>
        {eyebrow && <span className="badge">{eyebrow}</span>}
        <h2 className="h2" id={labelledBy ?? id}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage, noun }: { page: number; pageSize: number; total: number; onPage: (p: number) => void; noun: string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="pager">
      <span>Showing {from}–{to} of {total} {noun}</span>
      <span className="row">
        <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹ Previous</Button>
        <span className="mono">{page} / {pages}</span>
        <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next ›</Button>
      </span>
    </div>
  );
}

export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div>
      <ol className={`steps ${steps.length > 3 ? 'many' : ''}`} aria-label="Progress">
        {steps.map((s, i) => (
          <li key={s} className={i === current ? 'current' : i < current ? 'done' : ''} aria-current={i === current ? 'step' : undefined}>{s}</li>
        ))}
      </ol>
      {/* Screen readers already get this from the list above. */}
      {steps.length > 3 && <p className="step-now" aria-hidden>Step {current + 1} of {steps.length} · {steps[current]}</p>}
    </div>
  );
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="back-link">
      <Icon.ArrowLeft size={16} /> {children}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
type Toast = { id: number; message: string; tone?: 'error' };
const ToastContext = createContext<(message: string, tone?: 'error') => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone?: 'error') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toast-region" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.tone ?? ''}`}>{t.message}</div>)}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);
