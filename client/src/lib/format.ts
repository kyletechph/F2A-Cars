// Prices are stored in centavos (₱1 = 100) and shown in whole pesos.
const php0 = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-PH');

export const money = (cents: number | null | undefined) => (cents === null || cents === undefined ? '—' : php0.format(cents / 100));
export const compactMoney = (cents: number) => {
  const d = cents / 100;
  if (d >= 1_000_000) return `₱${(d / 1_000_000).toFixed(2)}M`;
  if (d >= 10_000) return `₱${(d / 1_000).toFixed(1)}K`;
  return php0.format(d);
};
export const km = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${num.format(n)} km`);
export const number = (n: number) => num.format(n);

export function dateTime(iso: string | null | undefined) {
  if (!iso) return '—';
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${time}`;
}

export const date = (iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) =>
  iso ? new Date(iso).toLocaleDateString('en-US', opts) : '—';

export function ago(iso: string | null | undefined) {
  if (!iso) return 'Never';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return 'Now';
  if (s < 3600) return `${Math.round(s / 60)} minutes ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} hours ago`;
  return date(iso);
}

/** Parses "₱1,250,000" or "1250000" into centavos. */
export const toCents = (value: string) => {
  const n = Number(value.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

export const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};
