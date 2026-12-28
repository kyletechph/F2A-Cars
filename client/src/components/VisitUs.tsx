import { mapEmbedUrl, mapLinkUrl, telHref, useBusiness } from '../lib/business';
import { useLang } from '../lib/i18n';
import { Icon } from './icons';

/** Messenger (when set up) and call buttons, side by side. */
export function ContactButtons() {
  const biz = useBusiness();
  const { t } = useLang();
  return (
    <div className="contact-buttons">
      {biz.messengerUrl && <a className="btn btn-quiet" href={biz.messengerUrl} target="_blank" rel="noreferrer"><Icon.Messenger size={18} /> {t('home.messenger')}</a>}
      <a className="btn btn-quiet" href={telHref(biz.supportPhone)}><Icon.Phone size={18} /> {t('home.callUs')}</a>
    </div>
  );
}

/** Address, hours, contact buttons and a Google map. `primary` is for pages where finding the showroom is the main task. */
export function VisitUs({ heading, primary }: { heading?: string; primary?: boolean }) {
  const biz = useBusiness();
  const { t } = useLang();
  return (
    <div className="visit">
      <div className="card stack" style={{ gap: 20 }}>
        {heading && <h2 className="h2">{heading}</h2>}
        <div className="info-row">
          <Icon.MapPin />
          <div><strong>{t('loc.address')}</strong><p className="silver small">{biz.address}</p></div>
        </div>
        {biz.directions && (
          <div className="info-row">
            <Icon.Compass />
            <div><strong>{t('loc.directions')}</strong><p className="silver small">{biz.directions}</p></div>
          </div>
        )}
        <div className="info-row">
          <Icon.Clock />
          <div><strong>{t('loc.hours')}</strong><p className="silver small">{biz.hours} · {t('loc.parking')}</p></div>
        </div>
        <div className="stack-sm" style={{ marginTop: 'auto' }}>
          <a className={`btn btn-block ${primary ? 'btn-primary' : 'btn-secondary'}`} href={mapLinkUrl(biz.address)} target="_blank" rel="noreferrer"><Icon.MapPin size={18} /> {t('home.getDirections')}</a>
          <ContactButtons />
        </div>
      </div>
      <iframe className="map-frame" title={t('loc.mapTitle')} src={mapEmbedUrl(biz.address)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
    </div>
  );
}
