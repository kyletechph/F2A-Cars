import type { Role } from './auth/permissions.js';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  status: 'active' | 'invited' | 'suspended';
  mfaEnabled: boolean;
  mfaSecret: string | null;
}

export interface AuthSession {
  id: string;
  stage: 'mfa_pending' | 'mfa_enrollment' | 'full';
  createdAt: Date;
  verifiedAt: Date | null;
  expiresAt: Date;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      id: string;
      auth?: { user: AuthUser; session: AuthSession };
    }
    interface Locals {
      auditRecorded?: boolean;
    }
  }
}
