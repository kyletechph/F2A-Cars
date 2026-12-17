import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { Empty, ErrorState, Loading } from '../../components/ui';
import { api } from '../../lib/api';
import { dateTime } from '../../lib/format';

interface Note { id: string; title: string; body: string; link: string | null; read: boolean; createdAt: string }

export function Notifications() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications', 'list'], queryFn: () => api.get<{ items: Note[]; unread: number }>('/me/notifications') });
  const markRead = useMutation({ mutationFn: () => api.post('/me/notifications/read-all'), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });

  // Opening the inbox marks everything read, after the list has rendered with its "new" markers.
  useEffect(() => {
    if (q.data?.unread) {
      const t = setTimeout(() => markRead.mutate(), 1500);
      return () => clearTimeout(t);
    }
  }, [q.data?.unread]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="container narrow" style={{ paddingBottom: 48 }}>
      <div className="page-head">
        <h1 className="h1">Notifications.</h1>
        <p className="silver">Updates on your applications, documents, offers and delivery.</p>
      </div>
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState error={q.error} retry={q.refetch} /> : q.data!.items.length === 0 ? (
        <Empty icon={<Icon.Bell />} title="You’re all caught up.">We’ll let you know when something needs your attention.</Empty>
      ) : (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {q.data!.items.map((n) => {
            const inner = (
              <div className="card card-tight row" style={{ alignItems: 'flex-start', borderColor: n.read ? undefined : 'var(--line-strong)' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', marginTop: 8, background: n.read ? 'transparent' : 'var(--red)', flexShrink: 0 }} aria-label={n.read ? undefined : 'New'} />
                <div className="grow stack-sm" style={{ gap: 2 }}>
                  <strong>{n.title}</strong>
                  <p className="small silver">{n.body}</p>
                  <span className="xs muted">{dateTime(n.createdAt)}</span>
                </div>
                {n.link && <Icon.ArrowRight size={16} />}
              </div>
            );
            return <li key={n.id}>{n.link ? <Link to={n.link}>{inner}</Link> : inner}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
