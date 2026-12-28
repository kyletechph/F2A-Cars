import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { useSaved } from '../../components/VehicleCard';
import { BackLink, ButtonLink, ErrorState, Loading, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { telHref, useBusiness } from '../../lib/business';
import { useCompare } from '../../lib/compare';
import { km, money } from '../../lib/format';
import { useLang } from '../../lib/i18n';
import type { Vehicle } from '../../lib/types';

export function VehicleDetails() {
  const { stockId = '' } = useParams();
  const { user } = useAuth();
  const { t } = useLang();
  const biz = useBusiness();
  const saved = useSaved();
  const compare = useCompare();
  const toast = useToast();
  const [photo, setPhoto] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const q = useQuery({ queryKey: ['vehicle', stockId], queryFn: () => api.get<{ vehicle: Vehicle }>(`/vehicles/${stockId}`) });

  if (q.isLoading) return <Loading />;
  if (q.isError)
    return (
      <div className="container section">
        <ErrorState error={q.error} />
        <div className="row" style={{ justifyContent: 'center' }}><ButtonLink to="/inventory" variant="secondary">{t('car.back')}</ButtonLink></div>
      </div>
    );
  const v = q.data!.vehicle;
  const photos = v.photos.length ? v.photos : ['/f2a-logo.png'];
  const isSaved = saved.isSaved(v.stockId);
  const buyHref = user ? `/buy/${v.stockId}` : `/sign-in?next=${encodeURIComponent(`/buy/${v.stockId}`)}`;
  const go = (i: number) => setPhoto((i + photos.length) % photos.length);

  const messenger = biz.messengerUrl && { href: biz.messengerUrl, target: '_blank', rel: 'noreferrer' };
  const promises = [t('car.why1'), t('car.why2'), t('car.why3'), t('car.why4')].map((s) => (
    <li key={s} style={{ alignItems: 'flex-start', fontSize: 15 }}><Icon.Check size={20} className="yes" style={{ flexShrink: 0 }} /> {s}</li>
  ));
  const specs = [
    [t('car.year'), v.year],
    [t('car.mileage'), km(v.mileage)],
    [t('car.transmission'), v.transmission],
    [t('car.engine'), v.engine],
    [t('car.fuel'), v.fuel],
    [t('car.drivetrain'), v.drivetrain],
  ];

  return (
    <div className="container page" style={{ gap: 8 }}>
      <div className="row-between">
        <BackLink to="/inventory">{t('car.back')}</BackLink>
        <div className="row" style={{ gap: 4 }}>
          <span className="small muted hide-mobile">{t('car.stock', { id: v.stockId })}</span>
          <button className="act" aria-pressed={isSaved} onClick={() => saved.toggle(v.stockId)}>
            <Icon.Heart size={18} filled={isSaved} /> {isSaved ? t('car.saved') : t('car.save')}
          </button>
          <button className="act" aria-label={compare.has(v.stockId) ? t('car.inComparison') : t('car.compare')} aria-pressed={compare.has(v.stockId)} onClick={() => !compare.toggle(v.stockId) && toast(t('card.compareFull'), 'error')}>
            <Icon.Grid size={18} /> <span className={compare.has(v.stockId) ? 'hide-mobile' : ''}>{compare.has(v.stockId) ? t('car.inComparison') : t('car.compare')}</span>
          </button>
        </div>
      </div>
      <div className="split car-page">
        <div className="split-main">
          <div className="gallery first">
            <button type="button" onClick={() => setFullscreen(true)} style={{ all: 'unset', cursor: 'zoom-in', display: 'block', width: '100%', height: '100%' }} aria-label={t('car.fullscreen')}>
              <img src={photos[photo]} alt={t('car.photo', { car: v.title, i: photo + 1, n: photos.length })} />
            </button>
            <button className="icon-btn expand" aria-label={t('car.fullscreen')} onClick={() => setFullscreen(true)}><Icon.Expand size={18} /></button>
            {photos.length > 1 && (
              <>
                <button className="icon-btn nav prev" aria-label={t('car.prev')} onClick={() => go(photo - 1)}><Icon.ArrowLeft /></button>
                <button className="icon-btn nav next" aria-label={t('car.next')} onClick={() => go(photo + 1)}><Icon.ArrowRight /></button>
              </>
            )}
            <span className="count" aria-hidden>{photo + 1} / {photos.length}</span>
          </div>
          <div className="thumbs">
            {photos.map((p, i) => (
              <button key={p + i} aria-current={i === photo} aria-label={t('car.showPhoto', { i: i + 1 })} onClick={() => setPhoto(i)}><img src={p} alt="" /></button>
            ))}
          </div>
          <section className="card stack" style={{ gap: 20 }}>
            <h2 className="h3">{t('car.essentials')}</h2>
            <div className="spec-grid three">
              {specs.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value ?? '—'}</strong></div>)}
            </div>
          </section>
          {(v.description || v.features.length > 0) && (
            <section className="card stack">
              <h2 className="h3">{t('car.about')}</h2>
              {v.description && <p className="silver">{v.description}</p>}
              {v.features.length > 0 && (
                <div className="row wrap" style={{ gap: 8 }}>{v.features.map((f) => <span key={f} className="feature"><Icon.Check size={16} /> {f}</span>)}</div>
              )}
            </section>
          )}
          <section className="card stack hide-desktop">
            <h2 className="h3">{t('car.why')}</h2>
            <ul className="checklist" style={{ gap: 12 }}>{promises}</ul>
          </section>
        </div>

        <div className="split-side">
          <div className="buy-card first">
            <div className="stack-sm" style={{ gap: 4 }}>
              <h1 className="h1">{v.title}</h1>
              <p className="silver">{[v.trim, v.exteriorColor].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="stack-sm" style={{ gap: 4 }}>
              <div className="row wrap" style={{ gap: '0 12px' }}>
                <span className="price" style={{ fontSize: 36 }}>{money(v.priceCents)}</span>
                <span className="negotiable"><Icon.Tag size={16} /> {t('car.negotiable')}</span>
              </div>
              {v.estimate && (
                <>
                  <p>{t('car.estimate', { monthly: money(v.estimate.monthlyCents), down: money(v.estimate.downPaymentCents), months: v.estimate.termMonths })}</p>
                  <p className="xs muted">{t('car.estimateNote', { apr: v.estimate.aprPercent })}</p>
                </>
              )}
            </div>

            <div className="contact-tiles hide-desktop">
              {messenger && <a {...messenger}><Icon.Messenger size={22} /> {t('home.messenger')}</a>}
              <a href={telHref(biz.supportPhone)}><Icon.Phone size={22} /> {t('car.callShort')}</a>
              <Link to={`/cars/${v.stockId}/inquire`}><Icon.Mail size={22} /> {t('car.inquireShort')}</Link>
            </div>

            <div className="stack-sm hide-mobile">
              <ButtonLink to={buyHref} block>{t('car.makeItYours')}</ButtonLink>
              {messenger && <a className="btn btn-secondary btn-block" {...messenger}><Icon.Messenger size={18} /> {t('car.messenger')}</a>}
              <div className="grid-2" style={{ gap: 8 }}>
                <a className="btn btn-quiet" style={{ padding: '0 12px' }} href={telHref(biz.supportPhone)} aria-label={t('car.call', { phone: biz.supportPhone })}><Icon.Phone size={18} /> {biz.supportPhone}</a>
                <Link className="btn btn-quiet" style={{ padding: '0 12px' }} to={`/cars/${v.stockId}/inquire`}><Icon.Mail size={18} /> {t('car.inquire')}</Link>
              </div>
            </div>

            <section className="stack-sm hide-mobile" style={{ gap: 12, paddingTop: 20, borderTop: '1px solid var(--line)' }}>
              <h2 className="h3" style={{ fontSize: 15 }}>{t('car.why')}</h2>
              <ul className="checklist" style={{ gap: 12 }}>{promises}</ul>
            </section>
          </div>
          <Link to="/trade-in" className="link-row">
            <Icon.Swap size={22} style={{ color: 'var(--red)', flexShrink: 0 }} />
            <span className="grow"><strong style={{ display: 'block' }}>{t('car.tradeQ')}</strong><span className="small silver">{t('car.tradeValue')}</span></span>
            <Icon.ArrowRight size={18} />
          </Link>
          <span className="xs muted hide-desktop">{t('car.stock', { id: v.stockId })}</span>
        </div>
      </div>

      <div className="buy-bar hide-desktop">
        <div>
          <div className="price" style={{ fontSize: 20, lineHeight: '26px' }}>{money(v.priceCents)}</div>
          {v.estimate && <div className="xs silver">{t('card.est', { monthly: money(v.estimate.monthlyCents) })}</div>}
        </div>
        <ButtonLink to={buyHref}>{t('car.makeItYours')}</ButtonLink>
      </div>

      {fullscreen && <Lightbox photos={photos} index={photo} title={v.title} onIndex={go} onClose={() => setFullscreen(false)} />}
    </div>
  );
}

function Lightbox({ photos, index, title, onIndex, onClose }: { photos: string[]; index: number; title: string; onIndex: (i: number) => void; onClose: () => void }) {
  const { t } = useLang();
  const [touchX, setTouchX] = useState<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onIndex(index + 1);
      if (e.key === 'ArrowLeft') onIndex(index - 1);
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [index, onIndex, onClose]);

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={title}>
      <div className="bar">
        <span>{title} · {index + 1} / {photos.length}</span>
        <button className="icon-btn" aria-label={t('car.close')} onClick={onClose} autoFocus><Icon.X /></button>
      </div>
      <div
        className="stage"
        onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX === null) return;
          const dx = e.changedTouches[0].clientX - touchX;
          if (Math.abs(dx) > 40) onIndex(index + (dx < 0 ? 1 : -1));
          setTouchX(null);
        }}
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <img src={photos[index]} alt={t('car.photo', { car: title, i: index + 1, n: photos.length })} />
        {photos.length > 1 && (
          <>
            <button className="icon-btn nav prev" aria-label={t('car.prev')} onClick={() => onIndex(index - 1)}><Icon.ArrowLeft /></button>
            <button className="icon-btn nav next" aria-label={t('car.next')} onClick={() => onIndex(index + 1)}><Icon.ArrowRight /></button>
          </>
        )}
      </div>
      {photos.length > 1 && (
        <div className="strip">
          {photos.map((p, i) => (
            <button key={p + i} aria-current={i === index} aria-label={t('car.showPhoto', { i: i + 1 })} onClick={() => onIndex(i)}><img src={p} alt="" /></button>
          ))}
        </div>
      )}
    </div>
  );
}
