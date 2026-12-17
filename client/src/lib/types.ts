export type Role = 'customer' | 'inventory_manager' | 'appraisal_reviewer' | 'administrator';
export type Permission =
  | 'workspace.access' | 'inventory.view' | 'inquiries.view' | 'inventory.edit' | 'inventory.publish' | 'tradeins.view' | 'tradeins.decide'
  | 'applications.view' | 'applications.review' | 'documents.view' | 'staff.manage' | 'audit.read' | 'settings.manage' | 'reports.view';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  roleLabel: string;
  isStaff: boolean;
  permissions: Permission[];
}

export interface Vehicle {
  id: string;
  stockId: string;
  make: string;
  model: string;
  year: number;
  trim: string | null;
  title: string;
  mileage: number;
  exteriorColor: string | null;
  bodyType: string | null;
  fuel: string | null;
  engine: string | null;
  transmission: string | null;
  drivetrain: string | null;
  priceCents: number | null;
  description: string | null;
  photos: string[];
  features: string[];
  certified: boolean;
  status: string;
  estimate: { downPaymentCents: number; termMonths: number; aprPercent: number; amountFinancedCents: number; monthlyCents: number } | null;
}

export interface StaffVehicle extends Vehicle {
  vin: string;
  acquisitionCostCents: number | null;
  inspectionPassed: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface Checklist {
  items: { key: string; label: string; ok: boolean }[];
  ready: boolean;
}

export interface Doc {
  id: string;
  type: string;
  label: string;
  status: 'requested' | 'scanning' | 'pending_review' | 'verified' | 'rejected' | 'not_ready';
  filename: string | null;
  sizeBytes: number | null;
  uploadedAt: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
}

export interface Address { line1: string; city: string; state?: string; zip: string }

export interface Application {
  id: string;
  reference: string;
  kind: 'purchase' | 'trade_in';
  status: string;
  stage: string;
  stageLabel: string;
  paymentMethod: 'finance' | 'cash' | null;
  details: any;
  offerCents: number | null;
  offerExpiresAt: string | null;
  lenderDecision: 'pending' | 'approved' | 'declined' | null;
  customerMessage: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  vehicle: Vehicle | null;
  documents: Doc[];
  history: { label: string; at: string; actor?: string }[];
  delivery: { method: 'home' | 'pickup'; address: Address | null; scheduledFor: string; timeWindow: string; instructions: string | null } | null;
}

export interface StaffApplication extends Application {
  internalNotes: { body: string; author: string; at: string }[];
  assignedTo: { id: string; name: string } | null;
  customer: { id: string; name: string; email: string; phone: string | null; address: Address | null } | null;
  vehicleVin?: string;
}

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
