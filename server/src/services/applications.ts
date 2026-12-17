import { one, query, type Db, pool } from '../db/pool.js';
import { notFound } from '../lib/http.js';
import { publicVehicle } from './vehicles.js';

export const REQUIRED_PURCHASE_DOCS = ['drivers_license', 'proof_of_address', 'proof_of_insurance'] as const;

export const DOC_LABELS: Record<string, string> = {
  drivers_license: 'Driver’s license',
  proof_of_address: 'Proof of address',
  proof_of_insurance: 'Proof of insurance',
  purchase_agreement: 'Purchase agreement',
  service_history: 'Service history',
  title: 'Vehicle title',
};

export const PURCHASE_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  documents_needed: 'Documents needed',
  in_review: 'Financing review',
  approved: 'Approved',
  delivery_scheduled: 'Delivery scheduled',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const TRADE_IN_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  in_review: 'In review',
  info_requested: 'Information requested',
  pending_second_review: 'Second review',
  offer_sent: 'Offer ready',
  accepted: 'Offer accepted',
  customer_declined: 'Offer declined',
  declined: 'Not approved',
  expired: 'Offer expired',
  completed: 'Completed',
};

/** Marks trade-in offers past their expiry date as expired, so every list and report agrees. */
export async function expireOffers(db: Db = pool) {
  await query(`UPDATE applications SET status = 'expired', updated_at = now() WHERE kind = 'trade_in' AND status = 'offer_sent' AND offer_expires_at < now()`, [], db);
}

export async function nextReference(kind: 'purchase' | 'trade_in', db: Db) {
  const seq = kind === 'purchase' ? 'purchase_ref_seq' : 'tradein_ref_seq';
  const row = await one<{ n: number }>(`SELECT nextval('${seq}')::int AS n`, [], db);
  return kind === 'purchase' ? `CL-${row!.n}` : `CL-T${row!.n}`;
}

export async function addEvent(db: Db, applicationId: string, label: string, actorId: string | null, customerVisible = true) {
  await query('INSERT INTO application_events (application_id, label, actor_id, customer_visible) VALUES ($1,$2,$3,$4)', [applicationId, label, actorId, customerVisible], db);
}

export async function notify(db: Db, userId: string, title: string, body: string, link?: string) {
  await query('INSERT INTO notifications (user_id, title, body, link) VALUES ($1,$2,$3,$4)', [userId, title, body, link ?? null], db);
}

export async function loadDocuments(applicationId: string, db: Db = pool) {
  const { rows } = await query('SELECT * FROM documents WHERE application_id = $1 ORDER BY created_at, doc_type', [applicationId], db);
  return rows.map((d) => ({
    id: d.id,
    type: d.doc_type,
    label: DOC_LABELS[d.doc_type] ?? d.doc_type,
    status: d.status,
    filename: d.filename,
    sizeBytes: d.size_bytes,
    uploadedAt: d.uploaded_at,
    verifiedAt: d.verified_at,
    rejectionReason: d.rejection_reason,
  }));
}

/** "Documents needed" is derived from the checklist rather than stored, so it can never drift. */
export function purchaseStage(status: string, docs: { type: string; status: string }[]) {
  if (status !== 'in_review') return status;
  const needs = docs.some((d) => (REQUIRED_PURCHASE_DOCS as readonly string[]).includes(d.type) && (d.status === 'requested' || d.status === 'rejected'));
  return needs ? 'documents_needed' : 'in_review';
}

export async function loadApplication(where: { reference: string; customerId?: string; kind?: string }, db: Db = pool, lock = false) {
  const params: unknown[] = [where.reference];
  let sql = 'SELECT * FROM applications WHERE reference = $1';
  if (where.customerId) {
    params.push(where.customerId);
    sql += ` AND customer_id = $${params.length}`;
  }
  if (where.kind) {
    params.push(where.kind);
    sql += ` AND kind = $${params.length}`;
  }
  if (lock) sql += ' FOR UPDATE';
  const app = await one(sql, params, db);
  if (!app) throw notFound('We couldn’t find that application.');
  return app;
}

/** Shape shared by customer and staff views. Staff-only fields are added by the staff serializer. */
export async function serializeApplication(app: any, db: Db = pool, opts: { staff?: boolean } = {}) {
  const [vehicle, docs, events, delivery, customer, assignee] = await Promise.all([
    app.vehicle_id ? one('SELECT * FROM vehicles WHERE id = $1', [app.vehicle_id], db) : undefined,
    loadDocuments(app.id, db),
    query(
      `SELECT e.label, e.created_at, u.first_name || ' ' || u.last_name AS actor FROM application_events e LEFT JOIN users u ON u.id = e.actor_id
        WHERE e.application_id = $1 ${opts.staff ? '' : 'AND e.customer_visible'} ORDER BY e.created_at DESC, e.id DESC`,
      [app.id],
      db,
    ),
    one('SELECT * FROM deliveries WHERE application_id = $1', [app.id], db),
    opts.staff ? one('SELECT id, email, first_name, last_name, phone, address FROM users WHERE id = $1', [app.customer_id], db) : undefined,
    opts.staff && app.assigned_to ? one(`SELECT id, first_name || ' ' || last_name AS name FROM users WHERE id = $1`, [app.assigned_to], db) : undefined,
  ]);
  const stage = app.kind === 'purchase' ? purchaseStage(app.status, docs) : app.status;
  const labels = app.kind === 'purchase' ? PURCHASE_STATUS_LABELS : TRADE_IN_STATUS_LABELS;
  let stageLabel = labels[stage] ?? stage;
  if (app.kind === 'purchase' && stage === 'in_review' && app.payment_method === 'cash') stageLabel = 'Final review';

  const base = {
    id: app.id,
    reference: app.reference,
    kind: app.kind,
    status: app.status,
    stage,
    stageLabel,
    paymentMethod: app.payment_method,
    details: app.details,
    offerCents: app.offer_cents,
    offerExpiresAt: app.offer_expires_at,
    lenderDecision: app.lender_decision,
    customerMessage: app.customer_message,
    submittedAt: app.submitted_at,
    createdAt: app.created_at,
    updatedAt: app.updated_at,
    version: app.version,
    vehicle: vehicle ? publicVehicle(vehicle) : null,
    documents: docs,
    history: events.rows.map((e) => ({ label: e.label, at: e.created_at, ...(opts.staff ? { actor: e.actor } : {}) })),
    delivery: delivery
      ? { method: delivery.method, address: delivery.address, scheduledFor: delivery.scheduled_for, timeWindow: delivery.time_window, instructions: delivery.instructions }
      : null,
  };
  if (!opts.staff) {
    // Valuation internals and the reviewer trail stay inside the workspace.
    if (base.details && typeof base.details === 'object') {
      const { secondReview, valuation, ...rest } = base.details as Record<string, unknown>;
      void secondReview;
      void valuation;
      base.details = rest;
    }
    return base;
  }
  return {
    ...base,
    internalNotes: app.internal_notes,
    assignedTo: assignee ? { id: assignee.id, name: assignee.name } : null,
    customer: customer ? { id: customer.id, name: `${customer.first_name} ${customer.last_name}`, email: customer.email, phone: customer.phone, address: customer.address } : null,
    vehicleVin: vehicle?.vin,
  };
}
