import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/icons';
import { BackLink, Button, ButtonLink, ErrorState, Loading, StatusBadge, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { dateTime } from '../../lib/format';
import type { Application, Doc } from '../../lib/types';
import { useApplication } from './shared';

const HELP: Record<string, string> = {
  drivers_license: 'Front of your valid license. All four corners visible.',
  proof_of_address: 'A utility bill, bank statement or lease from the last 60 days.',
  proof_of_insurance: 'Choose a file or take a clear photo. All corners and policy dates must be visible.',
};
const MAX = 10 * 1024 * 1024;

export function Documents() {
  const { ref = '' } = useParams();
  const app = useApplication(ref);

  if (app.isLoading) return <Loading />;
  if (app.isError) return <div className="container section"><ErrorState error={app.error} /></div>;
  const a = app.data!;
  const attention = a.documents.filter((d) => d.status === 'requested' || d.status === 'rejected');
  const canUpload = a.status === 'in_review';

  return (
    <div className="container narrow" style={{ paddingBottom: 48 }}>
      <div style={{ padding: '16px 0' }}><BackLink to="/garage">My Garage</BackLink></div>
      <div className="stack-lg">
        <div className="stack-sm">
          <h1 className="h1">Your documents.<br /><span className="silver">Safely in one place.</span></h1>
          <p className="small silver"><span className="mono">{a.reference}</span> · Only you and authorized reviewers can access these documents.</p>
        </div>

        {canUpload && attention.length > 0 && <span className="eyebrow" style={{ color: 'var(--warn)' }}>{attention.length} document{attention.length > 1 ? 's' : ''} need{attention.length === 1 ? 's' : ''} attention</span>}
        {canUpload && attention.map((d) => <UploadCard key={d.id} doc={d} reference={ref} />)}
        {!canUpload && a.status === 'draft' && <div className="alert">Submit your application first, then upload documents here.</div>}

        <section className="card stack">
          <h2 className="h3">Document checklist</h2>
          {a.documents.map((d) => (
            <div key={d.id} className="row-between">
              <div className="stack-sm" style={{ gap: 0 }}>
                <strong className="small">{d.label}</strong>
                <span className="xs muted">
                  {d.status === 'verified' ? `Verified ${dateTime(d.verifiedAt).toLowerCase()}` : d.status === 'pending_review' ? `Received ${dateTime(d.uploadedAt).toLowerCase()} · in review` : d.status === 'not_ready' ? 'Available after approval' : d.status === 'rejected' ? d.rejectionReason : 'Needed'}
                </span>
              </div>
              <StatusBadge status={d.status} />
            </div>
          ))}
        </section>

        <div className="alert small"><Icon.Help size={18} /> <span>Need to replace a verified document? Contact your team so we can keep your application accurate.</span></div>
        <ButtonLink to={`/garage/applications/${ref}`} variant="secondary" block>Back to application</ButtonLink>
      </div>
    </div>
  );
}

function UploadCard({ doc, reference }: { doc: Doc; reference: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<'idle' | 'uploading'>('idle');
  const [error, setError] = useState<string | null>(null);

  function choose(f: File | undefined) {
    setError(null);
    if (!f) return;
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(f.type)) return setError('Use a PDF, JPG or PNG file.');
    if (f.size > MAX) return setError('Files can be up to 10 MB.');
    setFile(f);
  }

  async function upload() {
    if (!file) return;
    setProgress('uploading');
    setError(null);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const r = await api.upload<{ application: Application }>(`/me/applications/${reference}/documents/${doc.type}`, fd);
      qc.setQueryData(['application', reference], r.application);
      qc.invalidateQueries({ queryKey: ['garage'] });
      toast(`${doc.label} received. We’ll confirm when it’s reviewed.`);
      setFile(null);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setProgress('idle');
    }
  }

  return (
    <div className="card stack" style={{ borderColor: doc.status === 'rejected' ? 'var(--danger)' : 'var(--line-strong)' }}>
      <div className="row"><Icon.Upload /> <strong>{doc.label}</strong></div>
      {doc.status === 'rejected' && doc.rejectionReason && <div className="alert error small">{doc.rejectionReason}</div>}
      {doc.status === 'requested' && doc.rejectionReason && <div className="alert warn small">{doc.rejectionReason}</div>}
      <p className="small silver">{HELP[doc.type]}</p>
      <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" capture="environment" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} aria-label={`Choose file for ${doc.label}`} />
      {file ? (
        <div className="surface row-between small">
          <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{file.name}</span>
          <span className="muted">{Math.round(file.size / 1024)} KB</span>
        </div>
      ) : (
        <Button variant="secondary" onClick={() => input.current?.click()}>Choose file or camera</Button>
      )}
      <span className="xs muted">PDF, JPG or PNG · Up to 10 MB per file</span>
      {error && <div className="alert error small" role="alert">{error}</div>}
      {file && (
        <div className="row">
          <Button loading={progress === 'uploading'} onClick={upload}>Upload securely</Button>
          <Button variant="ghost" onClick={() => setFile(null)} disabled={progress === 'uploading'}>Choose another</Button>
        </div>
      )}
    </div>
  );
}
