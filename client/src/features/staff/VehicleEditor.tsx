import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/icons';
import { Button, ErrorState, Loading, Modal, SelectInput, StatusBadge, TextArea, TextInput, useToast } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { money, toCents } from '../../lib/format';
import type { Checklist, StaffVehicle } from '../../lib/types';
import { WsHead } from './shared';

type Form = {
  vin: string; make: string; model: string; year: string; trim: string; mileage: string; exteriorColor: string; bodyType: string;
  fuel: string; engine: string; transmission: string; drivetrain: string; price: string; cost: string; description: string;
};
const EMPTY: Form = { vin: '', make: '', model: '', year: String(new Date().getFullYear()), trim: '', mileage: '', exteriorColor: '', bodyType: 'SUV', fuel: '', engine: '', transmission: 'Automatic', drivetrain: '', price: '', cost: '', description: '' };

const fromVehicle = (v: StaffVehicle): Form => ({
  vin: v.vin, make: v.make, model: v.model, year: String(v.year), trim: v.trim ?? '', mileage: String(v.mileage), exteriorColor: v.exteriorColor ?? '', bodyType: v.bodyType ?? 'SUV',
  fuel: v.fuel ?? '', engine: v.engine ?? '', transmission: v.transmission ?? '', drivetrain: v.drivetrain ?? '',
  price: v.priceCents != null ? String(v.priceCents / 100) : '', cost: v.acquisitionCostCents != null ? String(v.acquisitionCostCents / 100) : '', description: v.description ?? '',
});

function toPayload(f: Form) {
  const n = (s: string) => (s.trim() ? s.trim() : null);
  return {
    vin: f.vin.trim().toUpperCase(), make: f.make.trim(), model: f.model.trim(), year: Number(f.year), trim: n(f.trim), mileage: Number(f.mileage.replace(/\D/g, '')),
    exteriorColor: n(f.exteriorColor), bodyType: f.bodyType || null, fuel: n(f.fuel), engine: n(f.engine), transmission: n(f.transmission), drivetrain: n(f.drivetrain),
    priceCents: f.price ? toCents(f.price) : null, acquisitionCostCents: f.cost ? toCents(f.cost) : null, description: n(f.description),
  };
}

export function VehicleEditor() {
  const { stockId } = useParams();
  const isNew = !stockId;
  const { can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const editable = can('inventory.edit');
  const q = useQuery({ queryKey: ['staff', 'vehicle', stockId], queryFn: () => api.get<{ vehicle: StaffVehicle; checklist: Checklist }>(`/staff/inventory/${stockId}`), enabled: !isNew });
  const [form, setForm] = useState<Form>(EMPTY);
  const [baseline, setBaseline] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [conflict, setConflict] = useState<StaffVehicle | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [vinNote, setVinNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Set right before navigating away after a successful save, so the unsaved-changes guard lets it through.
  const leavingAfterSave = useRef(false);

  useEffect(() => {
    leavingAfterSave.current = false;
  }, [stockId]);

  useEffect(() => {
    if (q.data) {
      const f = fromVehicle(q.data.vehicle);
      setForm(f);
      setBaseline(f);
    }
  }, [q.data]);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !leavingAfterSave.current && dirty && editable && currentLocation.pathname !== nextLocation.pathname);

  if (!isNew && q.isLoading) return <Loading />;
  if (!isNew && q.isError) return <ErrorState error={q.error} retry={q.refetch} />;
  const v = q.data?.vehicle;
  const checklist = q.data?.checklist;
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const applyResult = (r: { vehicle: StaffVehicle; checklist: Checklist }) => {
    qc.setQueryData(['staff', 'vehicle', r.vehicle.stockId], r);
    qc.invalidateQueries({ queryKey: ['staff', 'inventory'] });
    const f = fromVehicle(r.vehicle);
    setForm(f);
    setBaseline(f);
  };

  async function decodeVin() {
    setVinNote(null);
    try {
      const d = await api.get<{ matched: boolean; make: string | null; model: string | null; trim: string | null; year: number | null; bodyType: string | null; checkDigitValid: boolean }>(`/vin/${form.vin.trim()}`);
      if (d.matched) {
        setForm({ ...form, make: d.make ?? form.make, model: d.model ?? form.model, trim: d.trim ?? form.trim, year: String(d.year ?? form.year), bodyType: d.bodyType ?? form.bodyType });
        setVinNote('VIN decoding completed. Verify the details below.');
      } else setVinNote('No automatic match. Enter the details from the title.');
      if (!d.checkDigitValid) setVinNote((n) => `${n} Check digit doesn’t validate — double-check the VIN.`);
    } catch (e) {
      setErrors({ vin: (e as ApiError).message });
    }
  }

  async function save() {
    setBusy('save');
    setErrors({});
    try {
      if (isNew) {
        const r = await api.post<{ vehicle: StaffVehicle; checklist: Checklist }>('/staff/inventory', toPayload(form));
        setBaseline(form);
        toast(`Draft ${r.vehicle.stockId} created`);
        qc.invalidateQueries({ queryKey: ['staff', 'inventory'] });
        leavingAfterSave.current = true;
        navigate(`/staff/inventory/${r.vehicle.stockId}`, { replace: true });
      } else {
        const r = await api.patch<{ vehicle: StaffVehicle; checklist: Checklist }>(`/staff/inventory/${stockId}`, { ...toPayload(form), version: v!.version });
        applyResult(r);
        toast('Draft saved');
      }
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 409 && (err.details as { latest?: StaffVehicle })?.latest) setConflict((err.details as { latest: StaffVehicle }).latest);
      else setErrors({ ...err.fieldErrors(), form: Array.isArray(err.details) && (err.details as { label?: string }[])[0]?.label ? `${err.message} Missing: ${(err.details as { label: string }[]).map((d) => d.label.toLowerCase()).join(', ')}.` : err.message });
    } finally {
      setBusy(null);
    }
  }

  async function lifecycle(action: string, label: string) {
    setBusy(action);
    setErrors({});
    try {
      const r = await api.post<{ vehicle: StaffVehicle; checklist: Checklist }>(`/staff/inventory/${stockId}/${action}`, { version: v!.version });
      applyResult(r);
      toast(label);
      setArchiveOpen(false);
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 409 && (err.details as { latest?: StaffVehicle })?.latest) setConflict((err.details as { latest: StaffVehicle }).latest);
      else setErrors({ form: Array.isArray(err.details) ? `${err.message} ${(err.details as { label: string }[]).map((d) => d.label).join(', ')}` : err.message });
    } finally {
      setBusy(null);
    }
  }

  async function uploadPhotos(files: FileList | null) {
    if (!files?.length) return;
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('photos', f));
    setBusy('photos');
    try {
      applyResult(await api.upload(`/staff/inventory/${stockId}/photos`, fd));
      toast('Photos uploaded');
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function reorder(photos: string[]) {
    try {
      applyResult(await api.put(`/staff/inventory/${stockId}/photos/order`, { photos, version: v!.version }));
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  }

  const readOnly = !editable || (v && ['sold', 'archived', 'reserved'].includes(v.status));
  const margin = form.price && form.cost ? toCents(form.price) - toCents(form.cost) : null;

  return (
    <>
      <WsHead
        title={isNew ? 'Build a better listing.' : `${v!.year} ${v!.make} ${v!.model}`}
        sub={<>Inventory / {isNew ? 'New vehicle' : <>Stock {v!.stockId} · <StatusBadge status={v!.status} /></>}</>}
        actions={!readOnly && <Button onClick={save} loading={busy === 'save'} disabled={!dirty && !isNew}>{isNew ? 'Create draft' : 'Save draft'}</Button>}
      />
      {errors.form && <div className="alert error" style={{ marginBottom: 16 }} role="alert">{errors.form}</div>}
      {v?.status === 'reserved' && <div className="alert warn" style={{ marginBottom: 16 }}>Reserved for a buyer. Editing is locked until the sale completes or is cancelled.</div>}

      <div className="ws-split">
        <div className="stack">
          <section className="card stack">
            <div className="row-between"><h2 className="h2">Vehicle details</h2>{v && <StatusBadge status={v.status} />}</div>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div className="grow"><TextInput label="VIN or chassis number" value={form.vin} onChange={(e) => setForm({ ...form, vin: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20) })} error={errors.vin} success={vinNote ?? undefined} disabled={readOnly} className="input mono" /></div>
              {!readOnly && <Button variant="secondary" onClick={decodeVin} disabled={form.vin.length !== 17} style={{ marginBottom: vinNote || errors.vin ? 22 : 0 }}>Decode</Button>}
            </div>
            <div className="grid-3">
              <TextInput label="Make" value={form.make} onChange={set('make')} error={errors.make} disabled={readOnly} />
              <TextInput label="Model" value={form.model} onChange={set('model')} error={errors.model} disabled={readOnly} />
              <TextInput label="Year" inputMode="numeric" value={form.year} onChange={set('year')} error={errors.year} disabled={readOnly} />
            </div>
            <div className="grid-3">
              <TextInput label="Trim" value={form.trim} onChange={set('trim')} disabled={readOnly} />
              <TextInput label="Mileage (km)" inputMode="numeric" value={form.mileage} onChange={set('mileage')} error={errors.mileage} disabled={readOnly} />
              <TextInput label="Exterior color" value={form.exteriorColor} onChange={set('exteriorColor')} disabled={readOnly} />
            </div>
            <div className="grid-3">
              <SelectInput label="Body type" value={form.bodyType} onChange={set('bodyType')} disabled={readOnly} options={['SUV', 'Sedan', 'Hatchback', 'MPV', 'Pickup', 'Crossover', 'Van', 'Coupe', 'Wagon', 'Convertible', 'Truck'].map((b) => ({ value: b, label: b }))} />
              <TextInput label="Fuel" value={form.fuel} onChange={set('fuel')} placeholder="Mild hybrid" disabled={readOnly} />
              <TextInput label="Engine" value={form.engine} onChange={set('engine')} placeholder="2.0L turbo I4" disabled={readOnly} />
            </div>
            <div className="grid-2">
              <TextInput label="Transmission" value={form.transmission} onChange={set('transmission')} disabled={readOnly} />
              <TextInput label="Drivetrain" value={form.drivetrain} onChange={set('drivetrain')} placeholder="All-wheel drive" disabled={readOnly} />
            </div>
            <TextArea label="Public description" value={form.description} onChange={set('description')} maxLength={4000} disabled={readOnly} />
          </section>

          {!isNew && (
            <section className="card stack">
              <div className="row-between">
                <h2 className="h2">Photos & gallery order</h2>
                {!readOnly && <><input ref={fileRef} type="file" accept="image/jpeg,image/png" multiple className="sr-only" onChange={(e) => uploadPhotos(e.target.files)} aria-label="Upload photos" /><Button variant="secondary" size="sm" loading={busy === 'photos'} onClick={() => fileRef.current?.click()}><Icon.Upload size={16} /> Upload photos</Button></>}
              </div>
              {v!.photos.length === 0 ? <p className="silver small">No photos yet. Upload at least three.</p> : (
                <div className="photo-strip">
                  {v!.photos.map((p, i) => (
                    <figure key={p + i}>
                      <img src={p} alt={`Photo ${i + 1}`} />
                      <figcaption>
                        <span className="badge">{i === 0 ? 'Cover' : i + 1}</span>
                        {!readOnly && (
                          <span className="row" style={{ gap: 2 }}>
                            <button className="icon-btn" style={{ width: 28, height: 28 }} aria-label="Move earlier" disabled={i === 0} onClick={() => { const a = [...v!.photos]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; reorder(a); }}><Icon.ArrowLeft size={14} /></button>
                            <button className="icon-btn" style={{ width: 28, height: 28 }} aria-label="Remove photo" onClick={() => reorder(v!.photos.filter((_, j) => j !== i))}><Icon.X size={14} /></button>
                          </span>
                        )}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
              <span className="xs muted">{v!.photos.length} photos · First image is the cover · JPG or PNG up to 10 MB</span>
            </section>
          )}
        </div>

        <div className="stack">
          <section className="card stack">
            <h2 className="h3">Pricing</h2>
            <TextInput label="Asking price (₱)" inputMode="decimal" value={form.price} onChange={set('price')} error={errors.priceCents} disabled={readOnly} />
            <TextInput label="Acquisition cost (internal)" inputMode="decimal" value={form.cost} onChange={set('cost')} hint="Internal costs are never shown to customers." disabled={readOnly} />
            {margin !== null && Number.isFinite(margin) && <p className="small silver">Gross margin at asking: <strong style={{ color: margin >= 0 ? 'var(--ok)' : 'var(--danger)' }}>{money(margin)}</strong></p>}
          </section>

          {!isNew && checklist && (
            <section className="card stack">
              <h2 className="h3">Ready to publish?</h2>
              <ul className="checklist">
                {checklist.items.map((i) => <li key={i.key} className={i.ok ? '' : 'muted'}>{i.ok ? <Icon.Check size={16} className="yes" /> : <span className="no">—</span>} {i.label}</li>)}
              </ul>
              {v!.status === 'live' && <Link to={`/cars/${v!.stockId}`} target="_blank" className="arrow-link small">View live listing <Icon.ArrowUpRight size={14} /></Link>}
              {can('inventory.publish') && v!.status === 'draft' && <Button disabled={!checklist.ready || dirty} loading={busy === 'publish'} onClick={() => lifecycle('publish', 'Listing published')}>Publish listing</Button>}
              {dirty && v!.status === 'draft' && <span className="xs muted">Save your changes before publishing.</span>}
              {editable && v!.status === 'draft' && !v!.inspectionPassed && <Button variant="secondary" loading={busy === 'send-to-inspection'} onClick={() => lifecycle('send-to-inspection', 'Sent to inspection')}>Send to inspection</Button>}
              {editable && v!.status === 'inspection' && <Button variant="secondary" loading={busy === 'pass-inspection'} onClick={() => lifecycle('pass-inspection', 'Inspection passed')}>Mark inspection passed</Button>}
              {can('inventory.publish') && v!.status === 'live' && <Button variant="secondary" loading={busy === 'unpublish'} onClick={() => lifecycle('unpublish', 'Listing unpublished')}>Unpublish</Button>}
              {can('inventory.publish') && ['draft', 'inspection', 'live'].includes(v!.status) && <Button variant="ghost" onClick={() => setArchiveOpen(true)}>{v!.status === 'live' ? 'Archive listing' : 'Archive draft'}</Button>}
              <span className="xs muted">Only published, available vehicles appear in customer inventory.</span>
            </section>
          )}
        </div>
      </div>

      <Modal open={archiveOpen} onClose={() => setArchiveOpen(false)} eyebrow="Archive vehicle" title="Remove this listing from sale?">
        {v && <div className="surface small">{v.year} {v.make} {v.model} · {v.stockId}<br /><span className="muted">Current asking price: {money(v.priceCents)}</span></div>}
        <p className="small silver">The listing disappears from public search. Historical applications, valuation records and audit history remain available. Reserved or sold vehicles require their dedicated lifecycle action instead.</p>
        <Button variant="danger" block loading={busy === 'archive'} onClick={() => lifecycle('archive', 'Listing archived')}>Archive listing</Button>
        <Button variant="secondary" block onClick={() => setArchiveOpen(false)}>Keep listing</Button>
      </Modal>

      <Modal open={Boolean(conflict)} onClose={() => setConflict(null)} eyebrow="Concurrent update" title="A teammate updated this vehicle.">
        <p className="small silver">Your changes haven’t been saved. The latest version has a price of {money(conflict?.priceCents)} and {conflict?.photos.length} photos.</p>
        <Button block onClick={() => { const f = fromVehicle(conflict!); qc.setQueryData(['staff', 'vehicle', stockId], (old: { checklist: Checklist } | undefined) => ({ vehicle: conflict, checklist: old?.checklist })); setBaseline(f); setForm(f); setConflict(null); q.refetch(); }}>Review latest version</Button>
        <Button variant="secondary" block onClick={() => setConflict(null)}>Keep editing</Button>
      </Modal>

      <Modal open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} eyebrow="Unsaved changes" title="Leave without saving?">
        <p className="small silver">You have unsaved changes to this vehicle. Your live listing is unchanged until a permitted publish action completes.</p>
        <Button block loading={busy === 'save'} onClick={async () => { await save(); blocker.proceed?.(); }}>Save draft & leave</Button>
        <Button variant="secondary" block onClick={() => blocker.reset?.()}>Keep editing</Button>
        <Button variant="ghost" block onClick={() => blocker.proceed?.()}>Discard changes</Button>
      </Modal>
    </>
  );
}
