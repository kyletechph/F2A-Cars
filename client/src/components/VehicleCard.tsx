import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api } from '../lib/api';
import { useCompare } from '../lib/compare';
import { km, money } from '../lib/format';
import type { Vehicle } from '../lib/types';
import { Icon } from './icons';
import { useToast } from './ui';
import { useLang } from '../lib/i18n';

/** Saved cars for the signed-in customer, shared across cards. */
export function useSaved() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const enabled = Boolean(user && !user.isStaff);
  const saved = useQuery({ queryKey: ['saved'], queryFn: () => api.get<{ items: (Vehicle & { available: boolean })[] }>('/me/saved'), enabled });
  const ids = new Set(saved.data?.items.map((v) => v.stockId));
  const mutate = useMutation({
    mutationFn: ({ stockId, save }: { stockId: string; save: boolean }) => (save ? api.put(`/me/saved/${stockId}`) : api.del(`/me/saved/${stockId}`)),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['saved'] });
      toast(v.save ? 'Saved to your garage' : 'Removed from saved cars');
    },
    onError: (e: Error) => toast(e.message, 'error'),
  });
  return {
    isSaved: (id: string) => ids.has(id),
    toggle: (id: string) => {
      if (!user) return navigate(`/sign-in?next=${encodeURIComponent(loc.pathname)}`);
      if (user.isStaff) return toast('Saved cars are for customer accounts.', 'error');
      mutate.mutate({ stockId: id, save: !ids.has(id) });
    },
    query: saved,
  };
}

/** One car. A photo card on wide screens, a compact row on phones unless `featured`. The whole card opens the car. */
export function VehicleCard({ v, saved, featured, className = '' }: { v: Vehicle; saved?: ReturnType<typeof useSaved>; featured?: boolean; className?: string }) {
  const { t } = useLang();
  const compare = useCompare();
  const toast = useToast();
  const isSaved = saved?.isSaved(v.stockId) ?? false;
  const est = v.estimate && t('card.est', { monthly: money(v.estimate.monthlyCents) });
  return (
    <article className={`vcard ${featured ? 'featured' : ''} ${className}`}>
      <div className="photo">
        <img src={v.photos[0] ?? '/f2a-logo.png'} alt="" loading="lazy" style={v.photos[0] ? undefined : { objectFit: 'contain', padding: '15%' }} />
      </div>
      <div className="body">
        <span className="price">{money(v.priceCents)}</span>
        <h3 className="title"><Link to={`/cars/${v.stockId}`}>{v.title}</Link></h3>
        <p className="small silver meta">{[v.trim, km(v.mileage)].filter(Boolean).join(' · ')}</p>
        {est && <span className="est-phone">{est}</span>}
      </div>
      <div className="foot">
        <label className="compare">
          <input
            type="checkbox"
            checked={compare.has(v.stockId)}
            onChange={() => !compare.toggle(v.stockId) && toast(t('card.compareFull'), 'error')}
            aria-label={`${t('card.compare')}: ${v.title}`}
          />
          {t('card.compare')}
        </label>
        {est && <span className="est">{est}</span>}
      </div>
      {saved && (
        <button type="button" className="save" aria-pressed={isSaved} aria-label={isSaved ? t('card.unsave', { car: v.title }) : t('card.save', { car: v.title })} onClick={() => saved.toggle(v.stockId)}>
          <Icon.Heart size={20} filled={isSaved} /> <span>{isSaved ? t('car.saved') : t('car.save')}</span>
        </button>
      )}
    </article>
  );
}

/** Explains the monthly figures on the cards. Shows nothing when no car has one. */
export function EstimateNote({ cars }: { cars: Vehicle[] }) {
  const { t } = useLang();
  const apr = cars.find((v) => v.estimate)?.estimate?.aprPercent;
  return apr === undefined ? null : <p className="xs muted">{t('card.estNote', { apr })}</p>;
}

export function VehicleGridSkeleton({ n = 3 }: { n?: number }) {
  return (
    <div className="cars">
      {Array.from({ length: n }).map((_, i) => <div key={i} className="skeleton" style={{ height: 360 }} />)}
    </div>
  );
}
