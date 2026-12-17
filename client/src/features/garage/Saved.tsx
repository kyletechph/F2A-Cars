import { Icon } from '../../components/icons';
import { useSaved, VehicleCard, VehicleGridSkeleton } from '../../components/VehicleCard';
import { ButtonLink, Empty, ErrorState } from '../../components/ui';

export function Saved() {
  const saved = useSaved();
  const q = saved.query;
  return (
    <div className="container" style={{ paddingBottom: 48 }}>
      <div className="page-head">
        <h1 className="h1">Saved cars.</h1>
        <p className="silver">Your shortlist. We’ll let you know if one is reserved.</p>
      </div>
      {q.isLoading ? <VehicleGridSkeleton /> : q.isError ? <ErrorState error={q.error} retry={q.refetch} /> : q.data!.items.length === 0 ? (
        <Empty icon={<Icon.Heart />} title="No saved cars yet." action={<ButtonLink to="/inventory">Browse inventory</ButtonLink>}>
          Tap the heart on any car to keep it here.
        </Empty>
      ) : (
        <div className="grid-3">
          {q.data!.items.map((v) =>
            v.available ? (
              <VehicleCard key={v.id} v={v} saved={saved} />
            ) : (
              <div key={v.id} className="vcard" style={{ opacity: 0.6 }}>
                <div className="photo"><img src={v.photos[0]} alt="" /></div>
                <div className="body">
                  <span className="badge warn dot" style={{ alignSelf: 'flex-start' }}>No longer available</span>
                  <strong>{v.title}</strong>
                  <button className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => saved.toggle(v.stockId)}>Remove</button>
                </div>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
