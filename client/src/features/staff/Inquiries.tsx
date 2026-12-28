import { useSearchParams, Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { Button, Empty, ErrorState, Loading, Pager, useToast } from '../../components/ui';
import { api, ApiError, qs } from '../../lib/api';
import { ago, dateTime } from '../../lib/format';
import { WsHead } from './shared';

interface Inquiry {
  id: string; reference: string; name: string; email: string; phone: string | null; topic: string; message: string | null;
  contactPreference: string; vehicle: string; stockId: string; createdAt: string; handledAt: string | null; handledBy: string | null;
}

export function Inquiries() {
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'open';
  const page = Number(params.get('page') ?? 1);
  const query = qs({ tab, page, pageSize: 20 });
  const list = useQuery({ queryKey: ['staff', 'inquiries', query], queryFn: () => api.get<{ items: Inquiry[]; total: number; counts: { open: number; handled: number } }>(`/staff/inquiries${query}`), placeholderData: keepPreviousData });
  const handled = useMutation({
    mutationFn: (id: string) => api.post(`/staff/inquiries/${id}/handled`),
    onSuccess: () => {
      toast('Marked as handled');
      qc.invalidateQueries({ queryKey: ['staff', 'inquiries'] });
      qc.invalidateQueries({ queryKey: ['staff', 'overview'] });
    },
    onError: (e: ApiError) => toast(e.message, 'error'),
  });

  return (
    <>
      <WsHead title="Customer inquiries" sub="Questions sent from “Inquire now” on each car. Oldest first, so nobody waits too long." />
      <div className="card card-flush">
        <div className="tabs" role="tablist" style={{ padding: '0 16px' }}>
          {[['open', 'Needs a reply'], ['handled', 'Handled']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams({ tab: k })}>{l}<span className="count">{list.data?.counts[k as 'open' | 'handled'] ?? 0}</span></button>
          ))}
        </div>
        {list.isLoading ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={list.refetch} /> : list.data!.items.length === 0 ? (
          <Empty icon={<Icon.Help />} title={tab === 'open' ? 'No inquiries waiting.' : 'Nothing handled yet.'}>New questions from customers will appear here.</Empty>
        ) : (
          <>
            <div className="stack" style={{ padding: 16 }}>
              {list.data!.items.map((i) => (
                <article key={i.id} className="surface stack">
                  <div className="row-between wrap">
                    <div>
                      <strong>{i.name}</strong> <span className="muted small">· {i.topic}</span>
                      <div className="xs silver"><span className="mono">{i.reference}</span> · {dateTime(i.createdAt)} ({ago(i.createdAt).toLowerCase()})</div>
                    </div>
                    <Link to={`/staff/inventory/${i.stockId}`} className="arrow-link small">{i.vehicle} <Icon.ArrowRight size={14} /></Link>
                  </div>
                  {i.message && <p className="small">“{i.message}”</p>}
                  <div className="row wrap small">
                    <a className="btn btn-secondary btn-sm" title={i.email} href={`mailto:${i.email}?subject=${encodeURIComponent(`Your inquiry about the ${i.vehicle}`)}`}><Icon.Mail size={16} /> {i.email}</a>
                    {i.phone && <a className="btn btn-secondary btn-sm" href={`tel:${i.phone}`}><Icon.Phone size={16} /> {i.phone}</a>}
                    <span className="muted">Prefers {i.contactPreference}</span>
                  </div>
                  {i.handledAt ? (
                    <span className="xs muted">Handled by {i.handledBy} · {dateTime(i.handledAt)}</span>
                  ) : (
                    <Button size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} loading={handled.isPending && handled.variables === i.id} onClick={() => handled.mutate(i.id)}>Mark as handled</Button>
                  )}
                </article>
              ))}
            </div>
            <Pager page={page} pageSize={20} total={list.data!.total} noun="inquiries" onPage={(p) => setParams({ tab, page: String(p) })} />
          </>
        )}
      </div>
    </>
  );
}
