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
    <div className="container page" style={{ paddingTop: 32 }}>
      <div className="page-title">
        <h1 className="h1">Notifications</h1>
        <p>Updates on your applications, documents, offers and delivery.</p>
      </div>
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState error={q.error} retry={q.refetch} /> : q.data!.items.length === 0 ? (
        <Empty icon={<Icon.Bell />} title="You’re all caught up.">We’ll let you know when something needs your attention.</Empty>
      ) : (
        <ul className="notes">
          {q.data!.items.map((n) => {
            const inner = (
              <>
                <Icon.Bell size={22} style={{ flexShrink: 0, color: n.read ? 'var(--muted)' : 'var(--red)' }} />
                <span className="grow stack-sm" style={{ gap: 4 }}>
                  <strong>{n.title}</strong>
                  <span className="small silver">{n.body}</span>
                  <span className="xs muted">{dateTime(n.createdAt)}</span>
                </span>
                {!n.read && <span className="badge danger dot">New</span>}
              </>
            );
            return <li key={n.id} className={n.read ? '' : 'new'}>{n.link ? <Link to={n.link}>{inner}</Link> : <div>{inner}</div>}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
