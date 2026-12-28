import { Icon } from '../../components/icons';
import { ButtonLink } from '../../components/ui';
import { VisitUs } from '../../components/VisitUs';
import { telHref, useBusiness } from '../../lib/business';
import { useLang } from '../../lib/i18n';

export function HowItWorks() {
  const steps = [
    [<Icon.Search key="1" />, 'Find your fit', 'Search inspected cars with clear prices, real photos and the essentials up front. Save favorites and compare up to three.'],
    [<Icon.File key="2" />, 'Choose how to pay', 'Finance with F2A or pay in full. Estimates are illustrative until a lender approves; no payment is taken online.'],
    [<Icon.Lock key="3" />, 'Share documents securely', 'Upload your license, proof of address and insurance. Only you and authorized reviewers can open them.'],
    [<Icon.Swap key="4" />, 'Trade in, if you like', 'Get a reviewed offer for your current car and apply it to your purchase or take the cash.'],
    [<Icon.Truck key="5" />, 'Schedule delivery', 'Once approved and signed, pick a day for home delivery or pickup. Reschedule up to 24 hours before.'],
  ] as const;
  return (
    <div className="container page" style={{ paddingTop: 32 }}>
      <h1 className="h1">The road ahead, made simple.</h1>
      <ol className="how">
        {steps.map(([icon, title, text], i) => (
          <li key={title}>
            <span className="icon">{icon}</span>
            <div><h2 className="h3">{i + 1}. {title}</h2><p className="silver" style={{ marginTop: 4 }}>{text}</p></div>
          </li>
        ))}
      </ol>
      <div className="row wrap" style={{ gap: 8 }}>
        <ButtonLink to="/inventory">Browse inventory</ButtonLink>
        <ButtonLink to="/trade-in" variant="secondary">Value my car</ButtonLink>
      </div>
    </div>
  );
}

export function Help() {
  const biz = useBusiness();
  const faqs = [
    ['Do online estimates affect my credit?', 'No. Estimates are illustrative. A credit inquiry happens only after you review the lender disclosures and authorize it.'],
    ['Who can see my documents?', 'Only you and authorized reviewers. Every staff view is recorded, and documents are never included in exports.'],
    ['Is the price negotiable?', 'Yes. Message us on Messenger or visit the showroom and we can talk price.'],
    ['Are the papers complete?', 'Yes. Every car comes with complete papers and its OR/CR, and we help with the transfer.'],
    ['How long is a trade-in offer valid?', 'Usually 7 days. The exact date is shown on your offer in My Garage.'],
  ];
  const ways = [
    ...(biz.messengerUrl ? [{ icon: <Icon.Messenger size={24} />, title: 'Messenger', text: 'Send us a message', href: biz.messengerUrl }] : []),
    { icon: <Icon.Phone size={24} />, title: 'Call us', text: biz.supportPhone, href: telHref(biz.supportPhone) },
    { icon: <Icon.Mail size={24} />, title: 'Email us', text: biz.supportEmail, href: `mailto:${biz.supportEmail}` },
  ];
  return (
    <div className="container page" style={{ paddingTop: 32 }}>
      <div className="page-title">
        <h1 className="h1">How can we help?</h1>
        <p>Real people, ready when you are.</p>
      </div>
      <div className="grid-3">
        {ways.map((w) => (
          <a key={w.title} className="link-row" href={w.href} target={w.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
            <span style={{ color: 'var(--red)', display: 'grid' }}>{w.icon}</span>
            <span className="grow"><strong style={{ display: 'block' }}>{w.title}</strong><span className="small silver" style={{ overflowWrap: 'anywhere' }}>{w.text}</span></span>
          </a>
        ))}
      </div>
      <div className="halves stack-lg">
        <section>
          <h2 className="h2" style={{ marginBottom: 8 }}>Common questions</h2>
          {faqs.map(([q, a]) => (
            <details key={q} className="faq">
              <summary>{q} <Icon.ChevronDown /></summary>
              <p className="silver">{a}</p>
            </details>
          ))}
        </section>
        <div className="stack">
          <section className="card stack-sm" id="privacy">
            <h2 className="h3">Privacy</h2>
            <p className="silver">We collect only what a purchase or trade-in needs. Marketing preferences are yours to control and never override essential transaction notices.</p>
          </section>
          <section className="card stack-sm" id="terms">
            <h2 className="h3">Terms</h2>
            <p className="silver">Financing estimates are illustrative and subject to lender approval. Trade-in offers are subject to in-person condition and title verification.</p>
          </section>
        </div>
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
    <div className="container page" style={{ paddingTop: 32, gap: 32 }}>
      <div className="halves stack" style={{ alignItems: 'center' }}>
        <div className="stack" style={{ gap: 20 }}>
          <h1 className="h1">{t('about.title')}</h1>
          <p className="lead">{t('about.lead')}</p>
          <h2 className="h3">{t('about.storyTitle')}</h2>
          <p className="silver">{t('about.story')}</p>
          <div><ButtonLink to="/inventory">{t('about.cta')}</ButtonLink></div>
        </div>
        <img src="/vehicles/bmw-330i-1.jpg" alt="" style={{ width: '100%', aspectRatio: '3/2', objectFit: 'cover', borderRadius: 12 }} />
      </div>
      <section className="stack">
        <h2 className="h2">{t('about.valuesTitle')}</h2>
        <div className="values">
          {values.map(([title, desc, icon]) => (
            <div key={title} className="card stack-sm">
              <span style={{ color: 'var(--red)', display: 'grid', justifyContent: 'start' }}>{icon}</span>
              <strong>{t(title)}</strong>
              <p className="small silver">{t(desc)}</p>
            </div>
          ))}
        </div>
      </section>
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
      <VisitUs primary />
    </div>
  );
}
