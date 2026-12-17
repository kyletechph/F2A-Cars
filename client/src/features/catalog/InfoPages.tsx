import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { ButtonLink } from '../../components/ui';
import { api } from '../../lib/api';

export function HowItWorks() {
  const steps = [
    ['01', 'Find your fit', 'Search inspected cars with clear prices, real photos and the essentials up front. Save favorites and compare up to three.'],
    ['02', 'Choose how to pay', 'Finance with F2A or pay in full. Estimates are illustrative until a lender approves; no payment is taken online.'],
    ['03', 'Share documents securely', 'Upload your license, proof of address and insurance. Only you and authorized reviewers can open them.'],
    ['04', 'Trade in, if you like', 'Get a reviewed offer for your current car and apply it to your purchase or take the cash.'],
    ['05', 'Schedule delivery', 'Once approved and signed, pick a day for home delivery or pickup. Reschedule up to 24 hours before.'],
  ];
  return (
    <div className="container" style={{ paddingBottom: 48 }}>
      <div className="page-head">
        <h1 className="display">The road ahead,<br /><span className="chrome-text">made simple.</span></h1>
      </div>
      <div className="stack">
        {steps.map(([n, t, d]) => (
          <div key={n} className="card row" style={{ alignItems: 'flex-start', gap: 24 }}>
            <span className="h2" style={{ color: 'var(--red)' }}>{n}</span>
            <div className="stack-sm"><h2 className="h2">{t}</h2><p className="silver">{d}</p></div>
          </div>
        ))}
      </div>
      <div className="row wrap" style={{ marginTop: 32 }}>
        <ButtonLink to="/inventory">Browse inventory</ButtonLink>
        <ButtonLink to="/trade-in" variant="secondary">Value my car</ButtonLink>
      </div>
    </div>
  );
}

export function Help() {
  const contact = useQuery({ queryKey: ['settings-public'], queryFn: () => api.get<{ supportEmail: string; supportPhone: string; businessName: string }>('/settings/public') });
  const faqs = [
    ['Is the price negotiable?', 'Our prices are set from live market data and shown up front, so there’s no haggling. Trade-in value can lower what you pay.'],
    ['Do online estimates affect my credit?', 'No. Estimates are illustrative. A credit inquiry happens only after you review the lender disclosures and authorize it.'],
    ['Who can see my documents?', 'Only you and authorized reviewers. Every staff view is recorded, and documents are never included in exports.'],
    ['Can I return the car?', 'Yes. Every F2A Certified car includes a 7-day return window from handover.'],
    ['How long is a trade-in offer valid?', 'Usually 7 days. The exact date is shown on your offer in My Garage.'],
  ];
  return (
    <div className="container narrow" style={{ paddingBottom: 48 }}>
      <div className="page-head">
        <h1 className="h1">How can we help?</h1>
        <p className="silver">Real people, ready when you are.</p>
      </div>
      <div className="grid-2" style={{ marginBottom: 32 }}>
        <a className="card stack-sm" href={`tel:${contact.data?.supportPhone ?? ''}`}><Icon.Help /><strong>Call us</strong><span className="silver small">{contact.data?.supportPhone ?? '…'}</span></a>
        <a className="card stack-sm" href={`mailto:${contact.data?.supportEmail ?? ''}`}><Icon.File /><strong>Email us</strong><span className="silver small">{contact.data?.supportEmail ?? '…'}</span></a>
      </div>
      <h2 className="h2" style={{ marginBottom: 16 }}>Common questions</h2>
      <div className="stack-sm">
        {faqs.map(([q, a]) => (
          <details key={q} className="card card-tight">
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{q}</summary>
            <p className="silver small" style={{ marginTop: 8 }}>{a}</p>
          </details>
        ))}
      </div>
      <div className="stack-sm" style={{ marginTop: 32 }}>
        <h2 className="h3" id="privacy">Privacy</h2>
        <p className="silver small">We collect only what a purchase or trade-in needs. Marketing preferences are yours to control and never override essential transaction notices.</p>
        <h2 className="h3" id="terms" style={{ marginTop: 16 }}>Terms</h2>
        <p className="silver small">Financing estimates are illustrative and subject to lender approval. Trade-in offers are subject to in-person condition and title verification.</p>
      </div>
    </div>
  );
}
