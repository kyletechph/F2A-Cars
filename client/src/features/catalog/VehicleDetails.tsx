import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { useSaved } from '../../components/VehicleCard';
import { BackLink, ButtonLink, ErrorState, Loading, useToast } from '../../components/ui';
import { api } from '../../lib/api';
import { useCompare } from '../../lib/compare';
import { miles, money } from '../../lib/format';
import type { Vehicle } from '../../lib/types';

export function VehicleDetails() {
  const { stockId = '' } = useParams();
  const { user } = useAuth();
  const saved = useSaved();
  const compare = useCompare();
  const toast = useToast();
  const [photo, setPhoto] = useState(0);
  const q = useQuery({ queryKey: ['vehicle', stockId], queryFn: () => api.get<{ vehicle: Vehicle }>(`/vehicles/${stockId}`) });

  if (q.isLoading) return <Loading />;
  if (q.isError)
    return (
      <div className="container section">
        <ErrorState error={q.error} />
        <div className="row" style={{ justifyContent: 'center' }}><ButtonLink to="/inventory" variant="secondary">Back to inventory</ButtonLink></div>
      </div>
    );
  const v = q.data!.vehicle;
  const photos = v.photos.length ? v.photos : ['/vehicles/volvo-xc60-1.jpg'];
  const isSaved = saved.isSaved(v.stockId);
  const buyHref = user ? `/buy/${v.stockId}` : `/sign-in?next=${encodeURIComponent(`/buy/${v.stockId}`)}`;

  return (
    <div className="container" style={{ paddingBottom: 48 }}>
      <div className="row-between" style={{ padding: '16px 0' }}>
        <BackLink to="/inventory">Back to inventory</BackLink>
        <span className="small muted mono">{String(photo + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}</span>
      </div>
      <div className="detail-grid">
        <div className="stack">
          <div className="gallery">
            <img src={photos[photo]} alt={`${v.title}, photo ${photo + 1} of ${photos.length}`} />
            {photos.length > 1 && (
              <>
                <button className="icon-btn nav prev" style={{ background: 'rgb(8 8 8 / 60%)' }} aria-label="Previous photo" onClick={() => setPhoto((photo - 1 + photos.length) % photos.length)}><Icon.ArrowLeft /></button>
                <button className="icon-btn nav next" style={{ background: 'rgb(8 8 8 / 60%)' }} aria-label="Next photo" onClick={() => setPhoto((photo + 1) % photos.length)}><Icon.ArrowRight /></button>
              </>
            )}
          </div>
          <div className="thumbs">
            {photos.map((p, i) => (
              <button key={p + i} aria-current={i === photo} aria-label={`Show photo ${i + 1}`} onClick={() => setPhoto(i)}><img src={p} alt="" /></button>
            ))}
          </div>
          <div className="card stack hide-mobile">
            <h2 className="h2">About this car</h2>
            <p className="silver">{v.description}</p>
            {v.features.length > 0 && (
              <div className="row wrap" style={{ gap: 8 }}>{v.features.map((f) => <span key={f} className="badge plain">{f}</span>)}</div>
            )}
          </div>
        </div>

        <div className="stack sticky">
          {v.certified && <span className="badge" style={{ alignSelf: 'flex-start' }}>F2A Certified</span>}
          <div className="stack-sm">
            <h1 className="h1">{v.title}</h1>
            <p className="silver">{[v.trim, v.exteriorColor].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="stack-sm">
            <span className="price" style={{ fontSize: 36 }}>{money(v.priceCents)}</span>
            {v.estimate && (
              <>
                <p className="small">Est. {money(v.estimate.monthlyCents)}/mo · {money(v.estimate.downPaymentCents)} down · {v.estimate.termMonths} months</p>
                <p className="xs muted">Illustrative financing at {v.estimate.aprPercent}% APR · subject to approval</p>
              </>
            )}
          </div>

          <div className="card stack">
            <h2 className="h3">The essentials</h2>
            <div className="spec-grid">
              <div><span>Year</span><strong>{v.year}</strong></div>
              <div><span>Engine</span><strong>{v.engine ?? '—'}</strong></div>
              <div><span>Mileage</span><strong>{miles(v.mileage)}</strong></div>
              <div><span>Fuel</span><strong>{v.fuel ?? '—'}</strong></div>
              <div><span>Transmission</span><strong>{v.transmission ?? '—'}</strong></div>
              <div><span>Drivetrain</span><strong>{v.drivetrain ?? '—'}</strong></div>
            </div>
          </div>

          <div className="card stack-sm">
            <h2 className="h3">Confidence comes standard</h2>
            <ul className="checklist">
              <li><Icon.Check size={16} className="yes" /> 150-point quality inspection</li>
              <li><Icon.Check size={16} className="yes" /> 7-day return window</li>
              <li><Icon.Check size={16} className="yes" /> Free vehicle history report</li>
            </ul>
          </div>

          <div className="action-bar">
            <ButtonLink to={buyHref} block>Make it yours</ButtonLink>
          </div>
          <div className="grid-2" style={{ gap: 8 }}>
            <ButtonLink to={`/cars/${v.stockId}/inquire`} variant="secondary">Inquire now</ButtonLink>
            <ButtonLink to="/trade-in" variant="secondary">Get trade-in value</ButtonLink>
          </div>
          <div className="row wrap small">
            <button className="btn btn-ghost btn-sm" aria-pressed={isSaved} onClick={() => saved.toggle(v.stockId)}>
              <Icon.Heart size={16} filled={isSaved} /> {isSaved ? 'Saved' : 'Save'}
            </button>
            <button className="btn btn-ghost btn-sm" aria-pressed={compare.has(v.stockId)} onClick={() => !compare.toggle(v.stockId) && toast('You can compare up to 3 cars.', 'error')}>
              <Icon.Grid size={16} /> {compare.has(v.stockId) ? 'In comparison' : 'Compare'}
            </button>
            <span className="muted xs" style={{ marginLeft: 'auto' }}>Stock {v.stockId}</span>
          </div>
          <div className="card stack hide-desktop">
            <h2 className="h3">About this car</h2>
            <p className="silver small">{v.description}</p>
            <Link to="/help" className="link small">Questions? We’re here to help</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
