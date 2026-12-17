/**
 * Role → permission map. This is the single source of truth for what each
 * staff role can do; the client mirrors it only to hide controls, never to enforce.
 */
export const ROLES = ['customer', 'inventory_manager', 'appraisal_reviewer', 'administrator'] as const;
export type Role = (typeof ROLES)[number];
export const STAFF_ROLES = ['inventory_manager', 'appraisal_reviewer', 'administrator'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const PERMISSIONS = [
  'workspace.access',
  'inventory.view',
  'inventory.edit',
  'inventory.publish',
  'inquiries.view',
  'tradeins.view',
  'tradeins.decide',
  'applications.view',
  'applications.review',
  'documents.view',
  'staff.manage',
  'audit.read',
  'settings.manage',
  'reports.view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const rolePermissions: Record<Role, readonly Permission[]> = {
  customer: [],
  inventory_manager: ['workspace.access', 'inventory.view', 'inventory.edit', 'inventory.publish', 'inquiries.view', 'reports.view'],
  appraisal_reviewer: ['workspace.access', 'inventory.view', 'tradeins.view', 'tradeins.decide', 'reports.view'],
  administrator: PERMISSIONS,
};

export function permissionsFor(role: Role): Permission[] {
  return [...rolePermissions[role]];
}

export function can(role: Role, permission: Permission): boolean {
  return rolePermissions[role].includes(permission);
}

export function isStaffRole(role: Role): role is StaffRole {
  return role !== 'customer';
}

export const ROLE_LABELS: Record<Role, string> = {
  customer: 'Customer',
  inventory_manager: 'Inventory manager',
  appraisal_reviewer: 'Appraisal reviewer',
  administrator: 'Administrator',
};
