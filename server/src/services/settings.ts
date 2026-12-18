import { z } from 'zod';
import { one, pool, type Db } from '../db/pool.js';

export const settingsSchema = z.object({
  businessName: z.string().min(1).max(120),
  supportEmail: z.string().email(),
  supportPhone: z.string().min(3).max(40),
  currency: z.literal('PHP'),
  timeZone: z.string().min(1),
  // Shown on the public site (footer, Location page, car pages).
  address: z.string().trim().min(3).max(200),
  directions: z.string().trim().max(300),
  hours: z.string().trim().min(2).max(80),
  facebookUrl: z.string().trim().url().max(200).or(z.literal('')),
  messengerUrl: z.string().trim().url().max(200).or(z.literal('')),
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
  supportEmail: 'franz_aldover2005@yahoo.com',
  supportPhone: '0927 775 5709',
  currency: 'PHP',
  timeZone: 'Asia/Manila',
  address: 'Timog Avenue, Quezon City, Metro Manila',
  directions: 'From EDSA, take the Quezon Avenue exit, then turn right onto Timog Avenue. Free customer parking.',
  hours: 'Open 24/7',
  facebookUrl: 'https://www.facebook.com/F2Acars',
  messengerUrl: 'https://m.me/F2Acars',
  security: { requireMfa: true, revokeSessionsOnRoleChange: true, reauthForRoleEdits: true, idleTimeoutMinutes: 15, maxSessionHours: 8 },
  communications: { applicationStatus: true, tradeInOffers: true, documentRequests: true, deliveryReminders: true, replyTo: 'franz_aldover2005@yahoo.com' },
  appraisal: { defaultOfferValidityDays: 7, secondReviewThresholdCents: 150_000_000, requireSecondReview: true }, // threshold ₱1,500,000
};

export async function getSettings(db: Db = pool): Promise<WorkspaceSettings & { version: number }> {
  const row = await one<{ settings: WorkspaceSettings; version: number }>('SELECT settings, version FROM workspace_settings WHERE id', [], db);
  if (!row) return { ...DEFAULT_SETTINGS, version: 0 };
  return { ...DEFAULT_SETTINGS, ...row.settings, currency: 'PHP', version: row.version };
}
