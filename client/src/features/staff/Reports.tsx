import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { Button, ErrorState, Loading, Modal, useToast } from '../../components/ui';
import { api, download } from '../../lib/api';
import { compactMoney, money } from '../../lib/format';
import { Stat, WsHead } from './shared';

interface ReportData {
  months: { month: string; label: string; sales: number; gross_cents: number; trade_ins_acquired: number; trade_ins_submitted: number; listings_published: number }[];
  funnel: { submitted: number; approved: number; delivered: number; appraisals: number; offers: number; accepted: number };
}

export function Reports() {
  const toast = useToast();
  const [months, setMonths] = useState(6);
  const [exported, setExported] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['staff', 'reports', months], queryFn: () => api.get<ReportData>(`/staff/reports?months=${months}`) });

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} retry={q.refetch} />;
  const d = q.data!;
  const totals = d.months.reduce((a, m) => ({ sales: a.sales + m.sales, gross: a.gross + m.gross_cents, acquired: a.acquired + m.trade_ins_acquired, published: a.published + m.listings_published }), { sales: 0, gross: 0, acquired: 0, published: 0 });
  const max = Math.max(1, ...d.months.flatMap((m) => [m.sales, m.trade_ins_acquired]));
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

  return (
    <>
      <WsHead
        title="Reports & analytics"
        sub="Sales, trade-ins and listings. Definitions are included in every export."
        actions={
          <>
            <select className="select" style={{ width: 'auto' }} aria-label="Period" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              <option value={3}>Last 3 months</option><option value={6}>Last 6 months</option><option value={12}>Last 12 months</option>
            </select>
            <Button variant="secondary" onClick={async () => { try { setExported(await download('/staff/reports/export.csv', 'report.csv')); } catch (e) { toast((e as Error).message, 'error'); } }}><Icon.Download size={16} /> Export</Button>
          </>
        }
      />
      <div className="grid-4" style={{ marginBottom: 16 }}>
        <Stat label="Vehicle sales" value={totals.sales} />
        <Stat label="Gross volume" value={compactMoney(totals.gross)} note="At asking price" />
        <Stat label="Trade-ins acquired" value={totals.acquired} />
        <Stat label="Listings published" value={totals.published} />
      </div>
      <div className="ws-split">
        <section className="card stack">
          <h2 className="h2">Monthly trend</h2>
          <div className="legend"><span>Vehicle sales</span><span className="b">Trade-ins acquired</span></div>
          <div className="bars">
            {d.months.map((m) => (
              <div className="group" key={m.month}>
                <div className="pair">
                  <div className="bar a" style={{ height: `${(m.sales / max) * 100}%` }} title={`${m.sales} sales`} />
                  <div className="bar b" style={{ height: `${(m.trade_ins_acquired / max) * 100}%` }} title={`${m.trade_ins_acquired} trade-ins`} />
                </div>
                <span className="xs muted">{m.label.split(' ')[0]}</span>
              </div>
            ))}
          </div>
          <table className="table">
            <thead><tr><th>Month</th><th>Sales</th><th>Gross</th><th>Appraisals</th><th>Acquired</th><th>Published</th></tr></thead>
            <tbody>{d.months.map((m) => <tr key={m.month}><td>{m.label}</td><td className="mono">{m.sales}</td><td className="mono">{money(m.gross_cents)}</td><td className="mono">{m.trade_ins_submitted}</td><td className="mono">{m.trade_ins_acquired}</td><td className="mono">{m.listings_published}</td></tr>)}</tbody>
          </table>
        </section>
        <section className="card stack">
          <h2 className="h2">Conversion (all time)</h2>
          <dl className="kv">
            <dt>Applications submitted</dt><dd className="mono">{d.funnel.submitted}</dd>
            <dt>Approved</dt><dd className="mono">{d.funnel.approved} · {pct(d.funnel.approved, d.funnel.submitted)}</dd>
            <dt>Delivered</dt><dd className="mono">{d.funnel.delivered} · {pct(d.funnel.delivered, d.funnel.approved)}</dd>
          </dl>
          <hr className="divider" />
          <dl className="kv">
            <dt>Appraisals</dt><dd className="mono">{d.funnel.appraisals}</dd>
            <dt>Offers made</dt><dd className="mono">{d.funnel.offers} · {pct(d.funnel.offers, d.funnel.appraisals)}</dd>
            <dt>Accepted</dt><dd className="mono">{d.funnel.accepted} · {pct(d.funnel.accepted, d.funnel.offers)}</dd>
          </dl>
          <p className="xs muted">Sales = purchase applications approved, scheduled or delivered, by month of last update.</p>
        </section>
      </div>

      <Modal open={Boolean(exported)} onClose={() => setExported(null)} eyebrow="Export ready" title="Your report is ready.">
        <div className="surface small"><span className="mono">{exported}</span><br /><span className="muted">Sales & trade-ins · last 12 months · includes source values and definitions</span></div>
        <p className="xs muted">The export respects your permissions and excludes private customer documents.</p>
        <Button variant="secondary" block onClick={() => setExported(null)}>Back to reports</Button>
      </Modal>
    </>
  );
}
