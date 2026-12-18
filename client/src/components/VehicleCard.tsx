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

export function VehicleCard({ v, saved }: { v: Vehicle; saved?: ReturnType<typeof useSaved> }) {
  const { t } = useLang();
  const compare = useCompare();
  const toast = useToast();
  const isSaved = saved?.isSaved(v.stockId) ?? false;
  return (
    <article className="vcard">
      <div className="photo">
        <Link to={`/cars/${v.stockId}`} tabIndex={-1} aria-hidden>
          <img src={v.photos[0] ?? '/f2a-logo.png'} alt="" loading="lazy" style={v.photos[0] ? undefined : { objectFit: 'contain', padding: '15%' }} />
        </Link>
        {saved && (
          <button className="save" aria-pressed={isSaved} aria-label={isSaved ? t('card.unsave', { car: v.title }) : t('card.save', { car: v.title })} onClick={() => saved.toggle(v.stockId)}>
            <Icon.Heart size={18} filled={isSaved} />
          </button>
        )}
        <label className="compare chip" style={{ minHeight: 32, background: 'rgb(8 8 8 / 70%)' }}>
          <input
            type="checkbox"
            checked={compare.has(v.stockId)}
            onChange={() => !compare.toggle(v.stockId) && toast(t('card.compareFull'), 'error')}
            style={{ accentColor: 'var(--red)' }}
          />
          {t('card.compare')}
        </label>
      </div>
      <div className="body">
        <h3 className="h3" style={{ fontSize: 20 }}>
          <Link to={`/cars/${v.stockId}`}>{v.title}</Link>
        </h3>
        <p className="small silver">{[v.trim, km(v.mileage)].filter(Boolean).join(' · ')}</p>
        <div className="row-between" style={{ marginTop: 'auto', paddingTop: 8 }}>
          <span className="price">{money(v.priceCents)}</span>
          <Link to={`/cars/${v.stockId}`} className="arrow-link small">{t('card.view')} <Icon.ArrowUpRight size={14} /></Link>
        </div>
        <Link to={`/cars/${v.stockId}/inquire`} className="ask"><Icon.Help size={14} /> {t('card.ask')}</Link>
      </div>
    </article>
  );
}

export function VehicleGridSkeleton({ n = 3 }: { n?: number }) {
  return (
    <div className="grid-3">
      {Array.from({ length: n }).map((_, i) => <div key={i} className="skeleton" style={{ height: 360 }} />)}
    </div>
  );
}
