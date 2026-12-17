import { z } from 'zod';
import { one, pool, type Db } from '../db/pool.js';

export const settingsSchema = z.object({
  businessName: z.string().min(1).max(120),
  supportEmail: z.string().email(),
  supportPhone: z.string().min(3).max(40),
  currency: z.literal('USD'),
  timeZone: z.string().min(1),
  security: z.object({
    requireMfa: z.literal(true), // Staff MFA can't be switched off from the UI.
    revokeSessionsOnRoleChange: z.boolean(),
    reauthForRoleEdits: z.boolean(),
    idleTimeoutMinutes: z.number().int().min(5).max(120),
    maxSessionHours: z.number().int().min(1).max(24),
  }),
  communications: z.object({
    applicationStatus: z.boolean(),
    tradeInOffers: z.boolean(),
    documentRequests: z.boolean(),
    deliveryReminders: z.boolean(),
    replyTo: z.string().email(),
  }),
  appraisal: z.object({
    defaultOfferValidityDays: z.number().int().min(1).max(30),
    secondReviewThresholdCents: z.number().int().min(0),
    requireSecondReview: z.boolean(),
  }),
});
export type WorkspaceSettings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  businessName: 'F2A Quality Cars',
  supportEmail: 'support@f2acars.com',
  supportPhone: '(800) 555-0148',
  currency: 'USD',
  timeZone: 'America/Los_Angeles',
  security: { requireMfa: true, revokeSessionsOnRoleChange: true, reauthForRoleEdits: true, idleTimeoutMinutes: 15, maxSessionHours: 8 },
  communications: { applicationStatus: true, tradeInOffers: true, documentRequests: true, deliveryReminders: true, replyTo: 'support@f2acars.com' },
  appraisal: { defaultOfferValidityDays: 7, secondReviewThresholdCents: 2_500_000, requireSecondReview: true },
};

export async function getSettings(db: Db = pool): Promise<WorkspaceSettings & { version: number }> {
  const row = await one<{ settings: WorkspaceSettings; version: number }>('SELECT settings, version FROM workspace_settings WHERE id', [], db);
  if (!row) return { ...DEFAULT_SETTINGS, version: 0 };
  return { ...DEFAULT_SETTINGS, ...row.settings, version: row.version };
}
