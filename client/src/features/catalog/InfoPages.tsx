import { useQuery } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { ButtonLink } from '../../components/ui';
import { VisitUs } from '../../components/VisitUs';
import { api } from '../../lib/api';
import { useLang } from '../../lib/i18n';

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
    ['Do online estimates affect my credit?', 'No. Estimates are illustrative. A credit inquiry happens only after you review the lender disclosures and authorize it.'],
    ['Who can see my documents?', 'Only you and authorized reviewers. Every staff view is recorded, and documents are never included in exports.'],
    ['Is the price negotiable?', 'Yes. Message us on Messenger or visit the showroom and we can talk price.'],
    ['Are the papers complete?', 'Yes. Every car comes with complete papers and its OR/CR, and we help with the transfer.'],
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

export function About() {
  const { t } = useLang();
  const values = [
    ['about.v1', 'about.v1d', <Icon.Tag key="1" />],
    ['about.v2', 'about.v2d', <Icon.File key="2" />],
    ['about.v3', 'about.v3d', <Icon.Clock key="3" />],
    ['about.v4', 'about.v4d', <Icon.Swap key="4" />],
  ] as const;
  return (
    <div className="container" style={{ paddingBottom: 48 }}>
      <div className="page-head narrow">
        <h1 className="display">{t('about.title')}</h1>
        <p className="lead">{t('about.lead')}</p>
      </div>
      <div className="grid-2" style={{ alignItems: 'start', marginBottom: 32 }}>
        <section className="card stack">
          <h2 className="h2">{t('about.storyTitle')}</h2>
          <p className="silver">{t('about.story')}</p>
          <ButtonLink to="/inventory" variant="secondary">{t('about.cta')}</ButtonLink>
        </section>
        <section className="stack">
          <h2 className="h2">{t('about.valuesTitle')}</h2>
          {values.map(([title, desc, icon]) => (
            <div key={title} className="info-row card card-tight">
              {icon}
              <div><strong>{t(title)}</strong><p className="small silver">{t(desc)}</p></div>
            </div>
          ))}
        </section>
      </div>
      <VisitUs heading={t('home.visitTitle')} />
    </div>
  );
}

export function LocationPage() {
  const { t } = useLang();
  return (
    <div className="container" style={{ paddingBottom: 48 }}>
      <div className="page-head">
        <h1 className="h1">{t('loc.title')}</h1>
        <p className="silver">{t('loc.sub')}</p>
      </div>
      <VisitUs />
    </div>
  );
}
