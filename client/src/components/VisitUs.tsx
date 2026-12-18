import { mapEmbedUrl, mapLinkUrl, telHref, useBusiness } from '../lib/business';
import { useLang } from '../lib/i18n';
import { Icon } from './icons';

/** Address, hours, contact buttons and a Google map. Used on the home page and the Location page. */
export function VisitUs({ heading }: { heading?: string }) {
  const biz = useBusiness();
  const { t } = useLang();
  return (
    <div className="visit">
      <div className="card stack">
        {heading && <h2 className="h1">{heading}</h2>}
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
          {biz.messengerUrl && (
            <a className="btn btn-messenger btn-block" href={biz.messengerUrl} target="_blank" rel="noreferrer"><Icon.Messenger size={18} /> {t('home.messageUs')}</a>
          )}
          <div className="grid-2" style={{ gap: 8 }}>
            <a className="btn btn-secondary" href={telHref(biz.supportPhone)}><Icon.Phone size={16} /> {t('home.callUs')}</a>
            <a className="btn btn-secondary" href={mapLinkUrl(biz.address)} target="_blank" rel="noreferrer"><Icon.MapPin size={16} /> {t('home.getDirections')}</a>
          </div>
        </div>
      </div>
      <iframe className="map-frame" title={t('loc.mapTitle')} src={mapEmbedUrl(biz.address)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
    </div>
  );
}
