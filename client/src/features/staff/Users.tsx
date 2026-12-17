import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { Button, Empty, ErrorState, Loading, Modal, Pager, SelectInput, StatusBadge, TextArea, TextInput, useToast } from '../../components/ui';
import { api, ApiError, qs } from '../../lib/api';
import { ago, date } from '../../lib/format';
import type { Role } from '../../lib/types';
import { ReauthField, WsHead } from './shared';

interface UserRow { id: string; email: string; name: string; role: Role; roleLabel: string; status: 'active' | 'invited' | 'suspended'; mfaEnabled: boolean; lastActiveAt: string | null; activeSessions: number; inviteExpiresAt: string | null; isYou: boolean }
interface RoleInfo { role: Role; label: string; permissions: { key: string; label: string; allowed: boolean }[] }

const ROLE_SUMMARY: Record<string, string> = {
  customer: 'Own garage, saved cars, applications and trade-ins. No staff access.',
  inventory_manager: 'Create and publish listings. No appraisals or user administration.',
  appraisal_reviewer: 'Review submissions and approve offers. No role management.',
  administrator: 'Manage inventory, appraisals, staff access and audit history.',
};

export function Users() {
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const type = params.get('type') ?? 'staff';
  const page = Number(params.get('page') ?? 1);
  const query = qs({ type, q: params.get('q'), role: params.get('role'), status: params.get('status'), page, pageSize: 10 });
  const list = useQuery({ queryKey: ['staff', 'users', query], queryFn: () => api.get<{ items: UserRow[]; total: number; counts: Record<string, number> }>(`/staff/users${query}`), placeholderData: keepPreviousData });
  const roles = useQuery({ queryKey: ['staff', 'roles'], queryFn: () => api.get<{ roles: RoleInfo[] }>('/staff/users/roles'), staleTime: Infinity });

  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState({ fullName: '', email: '', role: 'inventory_manager', note: '' });
  const [inviteResult, setInviteResult] = useState<{ devInviteUrl?: string; expiresAt: string } | null>(null);
  const [target, setTarget] = useState<{ user: UserRow; action: 'role' | 'suspend' | 'reactivate' } | null>(null);
  const [newRole, setNewRole] = useState<Role>('appraisal_reviewer');
  const [reason, setReason] = useState('');
  const [code, setCode] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  const refresh = () => qc.invalidateQueries({ queryKey: ['staff', 'users'] });

  const sendInvite = useMutation({
    mutationFn: () => api.post<{ devInviteUrl?: string; expiresAt: string }>('/staff/users/invitations', { ...invite, note: invite.note || undefined }),
    onSuccess: (r) => { setInviteResult(r); refresh(); },
  });
  const inviteAction = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'resend' | 'cancel' }) => (action === 'resend' ? api.post<{ devInviteUrl?: string }>(`/staff/users/${id}/invitation/resend`) : api.del<{ devInviteUrl?: string }>(`/staff/users/${id}/invitation`)),
    onSuccess: (r, v) => { toast(v.action === 'resend' ? 'Invitation resent' : 'Invitation cancelled'); if (r?.devInviteUrl) setInviteResult({ devInviteUrl: r.devInviteUrl, expiresAt: '' }); refresh(); },
    onError: (e: Error) => toast(e.message, 'error'),
  });
  const revoke = useMutation({ mutationFn: (id: string) => api.post<{ sessionsRevoked: number }>(`/staff/users/${id}/revoke-sessions`), onSuccess: (r) => { toast(`${r.sessionsRevoked} session${r.sessionsRevoked === 1 ? '' : 's'} revoked`); refresh(); } });
  const act = useMutation({
    mutationFn: () => {
      const u = target!.user;
      if (target!.action === 'role') return api.patch<{ sessionsRevoked: number }>(`/staff/users/${u.id}/role`, { role: newRole, reason, mfaCode: code });
      if (target!.action === 'suspend') return api.post<{ sessionsRevoked: number }>(`/staff/users/${u.id}/suspend`, { reason, mfaCode: code });
      return api.post<{ sessionsRevoked?: number }>(`/staff/users/${u.id}/reactivate`, { reason, mfaCode: code });
    },
    onSuccess: () => { toast(target!.action === 'role' ? 'Role changed · sessions revoked' : target!.action === 'suspend' ? 'Account suspended · sessions revoked' : 'Account reactivated'); closeTarget(); refresh(); },
    onError: (e: ApiError) => setActionError(e.message),
  });
  const closeTarget = () => { setTarget(null); setReason(''); setCode(''); setActionError(null); };

  const preview = roles.data?.roles.find((r) => r.role === invite.role);
  const fromPerms = target ? roles.data?.roles.find((r) => r.role === target.user.role)?.permissions ?? [] : [];
  const toPerms = roles.data?.roles.find((r) => r.role === newRole)?.permissions ?? [];
  const gains = toPerms.filter((p) => p.allowed && !fromPerms.find((f) => f.key === p.key)?.allowed).map((p) => p.label.toLowerCase());
  const losses = fromPerms.filter((p) => p.allowed && !toPerms.find((f) => f.key === p.key)?.allowed).map((p) => p.label.toLowerCase());

  return (
    <>
      <WsHead title="User administration" sub="Control who can access F2A Quality Cars and what they can do." actions={<Button onClick={() => { setInviteOpen(true); setInviteResult(null); }}><Icon.Plus size={16} /> Invite staff</Button>} />
      <div className="alert brand" style={{ marginBottom: 16 }}>
        <div><strong>Least privilege, by default.</strong><br /><span className="small">Only administrators can invite staff or change roles. Customers never receive access to staff routes or APIs. Invites expire after 72 hours.</span></div>
      </div>

      <div className="card card-flush">
        <div className="row wrap" style={{ padding: 16, gap: 12 }}>
          <form className="search-bar grow" style={{ minWidth: 240 }} onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() || null }); }}>
            <Icon.Search size={16} />
            <input aria-label="Search users" placeholder="Search users by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          {type === 'staff' && (
            <>
              <select className="select" style={{ width: 'auto' }} aria-label="Role" value={params.get('role') ?? ''} onChange={(e) => set({ role: e.target.value || null })}>
                <option value="">All roles</option>
                {roles.data?.roles.map((r) => <option key={r.role} value={r.role}>{r.label}</option>)}
              </select>
              <select className="select" style={{ width: 'auto' }} aria-label="Status" value={params.get('status') ?? ''} onChange={(e) => set({ status: e.target.value || null })}>
                <option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="invited">Invited</option>
              </select>
            </>
          )}
        </div>
        <div className="tabs" role="tablist" style={{ padding: '0 16px' }}>
          {[['staff', 'Staff', 'staff'], ['customers', 'Customers', 'customers'], ['invited', 'Pending invitations', 'invited']].map(([k, l, c]) => (
            <button key={k} role="tab" aria-selected={type === k} onClick={() => setParams({ type: k })}>{l}<span className="count">{list.data?.counts[c] ?? 0}</span></button>
          ))}
        </div>
        {list.isLoading ? <Loading /> : list.isError ? <ErrorState error={list.error} retry={list.refetch} /> : list.data!.items.length === 0 ? <Empty icon={<Icon.Users />} title="No one matches." /> : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Team member</th><th>Role</th><th>Status</th><th>Last active</th><th>Security</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {list.data!.items.map((u) => (
                    <tr key={u.id}>
                      <td><strong>{u.name}{u.isYou && <span className="muted"> (you)</span>}</strong><br /><span className="xs silver">{u.email}</span></td>
                      <td>{u.roleLabel}</td>
                      <td><StatusBadge status={u.status} /></td>
                      <td className="small silver">{u.status === 'invited' ? 'Not signed in' : ago(u.lastActiveAt)}</td>
                      <td className="small">{u.role === 'customer' ? '—' : u.status === 'suspended' ? 'Session revoked' : u.mfaEnabled ? 'MFA enabled' : `MFA required${u.inviteExpiresAt ? ` · expires ${date(u.inviteExpiresAt, { month: 'short', day: 'numeric' })}` : ''}`}</td>
                      <td>
                        {u.role !== 'customer' && !u.isYou && (
                          <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                            {u.status === 'active' && <Button size="sm" variant="ghost" onClick={() => { setTarget({ user: u, action: 'role' }); setNewRole(u.role === 'appraisal_reviewer' ? 'inventory_manager' : 'appraisal_reviewer'); }}>Change role</Button>}
                            {u.status === 'active' && <Button size="sm" variant="ghost" onClick={() => setTarget({ user: u, action: 'suspend' })}>Suspend</Button>}
                            {u.status === 'active' && u.activeSessions > 0 && <Button size="sm" variant="ghost" loading={revoke.isPending && revoke.variables === u.id} onClick={() => revoke.mutate(u.id)}>Revoke sessions</Button>}
                            {u.status === 'suspended' && u.mfaEnabled && <Button size="sm" variant="ghost" onClick={() => setTarget({ user: u, action: 'reactivate' })}>Reactivate</Button>}
                            {u.status === 'invited' && <><Button size="sm" variant="ghost" onClick={() => inviteAction.mutate({ id: u.id, action: 'resend' })}>Resend</Button><Button size="sm" variant="ghost" onClick={() => inviteAction.mutate({ id: u.id, action: 'cancel' })}>Cancel invite</Button></>}
                          </div>
                        )}
                        {u.role === 'customer' && u.activeSessions > 0 && <Button size="sm" variant="ghost" onClick={() => revoke.mutate(u.id)}>Sign out everywhere</Button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} pageSize={10} total={list.data!.total} noun={type === 'customers' ? 'customers' : 'people'} onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </div>

      <div className="grid-4" style={{ marginTop: 16 }}>
        {Object.entries(ROLE_SUMMARY).map(([r, s]) => (
          <div key={r} className="card card-tight stack-sm"><strong className="small">{r === 'customer' ? 'Customer' : roles.data?.roles.find((x) => x.role === r)?.label}</strong><span className="xs silver">{s}</span></div>
        ))}
      </div>
      <p className="xs muted" style={{ marginTop: 12 }}>Role changes require re-authentication and are recorded in the audit log.</p>

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} eyebrow="Invite a teammate" title="The right access. No more.">
        {inviteResult ? (
          <>
            <div className="alert ok small">Invitation sent to {invite.email}. It expires in 72 hours.</div>
            {inviteResult.devInviteUrl && <div className="alert warn small"><div>Development mode: email isn’t connected. Invitation link:<br /><a className="link mono xs" href={inviteResult.devInviteUrl} target="_blank" rel="noreferrer">{location.origin}{inviteResult.devInviteUrl}</a></div></div>}
            <p className="xs muted">An invitation does not create an active session. The recipient must accept, set up MFA and sign in.</p>
            <Button block onClick={() => { setInviteOpen(false); setInvite({ fullName: '', email: '', role: 'inventory_manager', note: '' }); }}>Done</Button>
          </>
        ) : (
          <>
            <TextInput label="Full name" value={invite.fullName} onChange={(e) => setInvite({ ...invite, fullName: e.target.value })} />
            <TextInput label="Work email" type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
            <SelectInput label="Role" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })} options={(roles.data?.roles ?? []).map((r) => ({ value: r.role, label: r.label }))} />
            {preview && (
              <div className="surface stack-sm">
                <span className="xs muted">Permission preview · Cannot grant additional permissions through this form.</span>
                <ul className="checklist">{preview.permissions.map((p) => <li key={p.key} className="small">{p.allowed ? <Icon.Check size={14} className="yes" /> : <span className="no">—</span>} <span className="grow">{p.label}</span><span className={p.allowed ? 'xs' : 'xs muted'}>{p.allowed ? 'Allowed' : 'Not allowed'}</span></li>)}</ul>
              </div>
            )}
            <TextArea label="Invitation note (optional)" value={invite.note} onChange={(e) => setInvite({ ...invite, note: e.target.value })} />
            <p className="xs muted">MFA is required before workspace access.</p>
            {sendInvite.error && <div className="alert error small">{(sendInvite.error as ApiError).message}</div>}
            <Button block loading={sendInvite.isPending} disabled={invite.fullName.trim().length < 2 || !invite.email.includes('@')} onClick={() => sendInvite.mutate()}>Send staff invitation</Button>
          </>
        )}
      </Modal>

      <Modal open={Boolean(target)} onClose={closeTarget} eyebrow={target?.action === 'role' ? 'Edit staff role' : target?.action === 'suspend' ? 'Suspend staff' : 'Reactivate staff'} title={target?.action === 'role' ? `Change ${target.user.name.split(' ')[0]}’s access?` : target?.action === 'suspend' ? 'Suspend this account?' : 'Reactivate this account?'}>
        {target && <div className="surface small">{target.user.name} · {target.user.email}<br /><span className="muted">Current role: {target.user.roleLabel}</span></div>}
        {target?.action === 'role' && (
          <>
            <SelectInput label="New role" value={newRole} onChange={(e) => setNewRole(e.target.value as Role)} options={(roles.data?.roles ?? []).filter((r) => r.role !== target.user.role).map((r) => ({ value: r.role, label: r.label }))} />
            {gains.length > 0 && <p className="small">Will gain: {gains.join(', ')}.</p>}
            {losses.length > 0 && <p className="small">Will lose: {losses.join(', ')}.</p>}
            <p className="xs muted">Active sessions are revoked. Verify your identity to apply the change.</p>
          </>
        )}
        {target?.action === 'suspend' && <p className="small silver">All active sessions will be revoked immediately; business records remain intact.</p>}
        <TextArea label="Internal reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Temporary access review" />
        <ReauthField value={code} onChange={setCode} />
        {actionError && <div className="alert error small">{actionError}</div>}
        <Button block variant={target?.action === 'suspend' ? 'danger' : 'primary'} loading={act.isPending} disabled={reason.trim().length < 3 || code.length !== 6} onClick={() => act.mutate()}>
          {target?.action === 'role' ? 'Verify & change role' : target?.action === 'suspend' ? 'Verify & suspend' : 'Verify & reactivate'}
        </Button>
        <Button variant="secondary" block onClick={closeTarget}>{target?.action === 'suspend' ? 'Keep access' : 'Cancel'}</Button>
      </Modal>
    </>
  );
}
