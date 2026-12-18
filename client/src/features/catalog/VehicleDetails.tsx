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

  return (
    <div className="container" style={{ paddingBottom: 48 }}>
      <div className="row-between" style={{ padding: '16px 0' }}>
        <BackLink to="/inventory">{t('car.back')}</BackLink>
        <span className="small muted mono">{String(photo + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}</span>
      </div>
      <div className="detail-grid">
        <div className="stack">
          <div className="gallery">
            <button type="button" onClick={() => setFullscreen(true)} style={{ all: 'unset', cursor: 'zoom-in', display: 'block', width: '100%', height: '100%' }} aria-label={t('car.fullscreen')}>
              <img src={photos[photo]} alt={t('car.photo', { car: v.title, i: photo + 1, n: photos.length })} />
            </button>
            <button className="icon-btn expand" aria-label={t('car.fullscreen')} onClick={() => setFullscreen(true)}><Icon.Expand size={18} /></button>
            {photos.length > 1 && (
              <>
                <button className="icon-btn nav prev" style={{ background: 'rgb(8 8 8 / 60%)' }} aria-label={t('car.prev')} onClick={() => go(photo - 1)}><Icon.ArrowLeft /></button>
                <button className="icon-btn nav next" style={{ background: 'rgb(8 8 8 / 60%)' }} aria-label={t('car.next')} onClick={() => go(photo + 1)}><Icon.ArrowRight /></button>
              </>
            )}
          </div>
          <div className="thumbs">
            {photos.map((p, i) => (
              <button key={p + i} aria-current={i === photo} aria-label={t('car.showPhoto', { i: i + 1 })} onClick={() => setPhoto(i)}><img src={p} alt="" /></button>
            ))}
          </div>
          <div className="card stack hide-mobile">
            <h2 className="h2">{t('car.about')}</h2>
            <p className="silver">{v.description}</p>
            {v.features.length > 0 && (
              <div className="row wrap" style={{ gap: 8 }}>{v.features.map((f) => <span key={f} className="badge plain">{f}</span>)}</div>
            )}
          </div>
        </div>

        <div className="stack sticky">
          <div className="stack-sm">
            <h1 className="h1">{v.title}</h1>
            <p className="silver">{[v.trim, v.exteriorColor].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="stack-sm">
            <span className="price" style={{ fontSize: 36 }}>{money(v.priceCents)}</span>
            <span className="negotiable"><Icon.Tag size={14} /> {t('car.negotiable')}</span>
            {v.estimate && (
              <>
                <p className="small">{t('car.estimate', { monthly: money(v.estimate.monthlyCents), down: money(v.estimate.downPaymentCents), months: v.estimate.termMonths })}</p>
                <p className="xs muted">{t('car.estimateNote', { apr: v.estimate.aprPercent })}</p>
              </>
            )}
          </div>

          <div className="action-bar">
            <ButtonLink to={buyHref} block>{t('car.makeItYours')}</ButtonLink>
          </div>
          {biz.messengerUrl && (
            <a className="btn btn-messenger btn-block" href={biz.messengerUrl} target="_blank" rel="noreferrer"><Icon.Messenger size={18} /> {t('car.messenger')}</a>
          )}
          <div className="grid-2" style={{ gap: 8 }}>
            <a className="btn btn-secondary" href={telHref(biz.supportPhone)}><Icon.Phone size={16} /> {t('car.call', { phone: biz.supportPhone })}</a>
            <ButtonLink to={`/cars/${v.stockId}/inquire`} variant="secondary">{t('car.inquire')}</ButtonLink>
          </div>

          <div className="card stack">
            <h2 className="h3">{t('car.essentials')}</h2>
            <div className="spec-grid">
              <div><span>{t('car.year')}</span><strong>{v.year}</strong></div>
              <div><span>{t('car.engine')}</span><strong>{v.engine ?? '—'}</strong></div>
              <div><span>{t('car.mileage')}</span><strong>{km(v.mileage)}</strong></div>
              <div><span>{t('car.fuel')}</span><strong>{v.fuel ?? '—'}</strong></div>
              <div><span>{t('car.transmission')}</span><strong>{v.transmission ?? '—'}</strong></div>
              <div><span>{t('car.drivetrain')}</span><strong>{v.drivetrain ?? '—'}</strong></div>
            </div>
          </div>

          <div className="card stack-sm">
            <h2 className="h3">{t('car.why')}</h2>
            <ul className="checklist">
              <li><Icon.Check size={16} className="yes" /> {t('car.why1')}</li>
              <li><Icon.Check size={16} className="yes" /> {t('car.why2')}</li>
              <li><Icon.Check size={16} className="yes" /> {t('car.why3')}</li>
              <li><Icon.Check size={16} className="yes" /> {t('car.why4')}</li>
            </ul>
          </div>

          <div className="row wrap small">
            <button className="btn btn-ghost btn-sm" aria-pressed={isSaved} onClick={() => saved.toggle(v.stockId)}>
              <Icon.Heart size={16} filled={isSaved} /> {isSaved ? t('car.saved') : t('car.save')}
            </button>
            <button className="btn btn-ghost btn-sm" aria-pressed={compare.has(v.stockId)} onClick={() => !compare.toggle(v.stockId) && toast(t('card.compareFull'), 'error')}>
              <Icon.Grid size={16} /> {compare.has(v.stockId) ? t('car.inComparison') : t('car.compare')}
            </button>
            <Link to="/trade-in" className="btn btn-ghost btn-sm"><Icon.Swap size={16} /> {t('car.tradeValue')}</Link>
            <span className="muted xs" style={{ marginLeft: 'auto' }}>{t('car.stock', { id: v.stockId })}</span>
          </div>
          <div className="card stack hide-desktop">
            <h2 className="h3">{t('car.about')}</h2>
            <p className="silver small">{v.description}</p>
            <Link to="/help" className="link small">{t('car.questions')}</Link>
          </div>
        </div>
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
