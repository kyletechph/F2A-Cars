# F2A Quality Cars

Full-stack web app built from the `F2A Cars.zip` design archive: a customer portal for finding, buying and trading in cars, and a separate, MFA-protected staff workspace for running the showroom.

```
client/   React 19 + TypeScript + Vite · React Router · TanStack Query
server/   Node.js + Express 5 + PostgreSQL · zod · bcrypt · TOTP (otplib)
```

## Run it locally

You need Node 20+ and PostgreSQL 14+.

```bash
# 1. Database
createuser f2a --pwprompt          # password: f2a_dev_password (or change DATABASE_URL)
createdb f2a --owner f2a

# 2. API  (http://localhost:4000)
cd server
cp .env.example .env               # optional; edit DATABASE_URL if your Postgres user/password differ
npm install
npm run db:reset                   # create the schema and load demo data
npm run dev

# 3. Web app  (http://localhost:5173, proxies /api and /media to the API)
cd ../client
npm install
npm run dev
```

### Demo accounts

Every account uses the password `F2A-demo-2026!`.

| Account | Role | Notes |
|---|---|---|
| `alex.morgan@email.com` | Customer | Application CL-2048, trade-in CL-T1082, saved cars |
| `priya.shah@email.com` | Customer | CL-2047 (documents needed), trade-in offer CL-T1081 |
| `avery.martin@email.com` | Customer | CL-2045, approved, ready for agreement and delivery |
| `jordan@f2acars.com` | Administrator | Full access |
| `taylor@f2acars.com` | Appraisal reviewer | Trade-in decisions |
| `casey@f2acars.com` | Inventory manager | Listings and publishing |
| `drew@f2acars.com` | Inventory manager | Suspended; can't sign in |

Staff sign-in asks for an authenticator code after the password. For the demo accounts, print the current code with:

```bash
cd server && npm run mfa:code -- jordan@f2acars.com
```

## How it fits together

### Portal and workspace are kept apart

- **Separate route trees and layouts.** `PortalLayout` serves `/`, `/inventory`, `/garage/...`. The staff workspace lives under `/staff/*` with its own `StaffLayout`. It is loaded with `lazy()`, so customers never download staff code. The build produces a separate `StaffRoutes-*.js` chunk.
- **Client guards** (`client/src/auth/guards.tsx`): `RequireCustomer`, `RequireStaff`, `RequirePermission` and `GuestOnly`. A customer who opens a staff URL sees the 403 "This space is for staff" screen and no staff content. Staff who open customer transaction pages are sent to their workspace.
- **Server enforcement** (`server/src/middleware/auth.ts`): the client guards are for convenience only. Every `/api/staff/*` route goes through `requireStaff`, which requires an MFA-verified session from an active staff account. Each route then checks permissions with `requirePermission(...)`. `/api/me/*` accepts customer accounts only. Denied attempts are written to the audit log.

### Roles (`server/src/auth/permissions.ts`)

| Permission | Inventory manager | Appraisal reviewer | Administrator |
|---|:-:|:-:|:-:|
| View, edit and publish inventory | ✓ | view only | ✓ |
| Trade-in decisions | | ✓ | ✓ |
| Purchase applications and documents | | | ✓ |
| Staff access, audit log, settings | | | ✓ |
| Reports | ✓ | ✓ | ✓ |

### Authentication

- Sessions use random tokens in httpOnly, SameSite=Lax cookies. Only a SHA-256 hash of each token is stored, in `sessions`, so any session can be revoked server-side.
- Staff sign-in takes two steps. The password gives an `mfa_pending` session that unlocks nothing. A valid TOTP code swaps it for a full session. Staff sessions also follow the workspace idle-timeout and maximum-length settings.
- Rate limits apply to login, MFA, password reset and invitations. An unknown email and a wrong password return the same error message.
- Every mutation must include an `X-Requested-With` header and come from an allowed origin (CSRF protection).
- Staff join by invitation: an administrator invites, the person sets a password, scans a QR code into an authenticator app, and verifies a code. No session exists before that last step.
- Role changes, suspensions and security-policy edits ask for a fresh authenticator code. Role changes and suspensions end the person's active sessions.

### Data model (`server/src/db/migrations/001_init.sql`)

- `users`: customers and staff, with `role` and `status` enums and TOTP secrets.
- `vehicles`: listings with a status lifecycle (`draft → inspection → draft → live → reserved → sold`, or `archived`), an internal acquisition cost and a `version` column for optimistic locking.
- `applications`: purchases and trade-ins in one table, distinguished by `kind`. Each has its own state machine, a `details` JSONB field and a `version` column.
- `audit_logs`: **append-only**. Database triggers reject every UPDATE, DELETE and TRUNCATE.
- Supporting tables: `sessions`, `password_resets`, `staff_invitations`, `documents`, `deliveries`, `application_events`, `saved_vehicles`, `inquiries`, `notifications`, `workspace_settings`.

### How staff changes are recorded

Every staff handler that changes state writes its audit entry inside the **same transaction** as the change, using `recordAudit(req, {...}, db)`. The entry includes before and after values, and secrets are removed automatically. As a safety net, `auditStaffMutations` watches every successful staff POST, PUT, PATCH or DELETE that finishes without an entry and writes a minimal one. The tests check that this fallback never actually fires. Viewing a customer document and running exports are audited too.

### Workflows

- **Catalog**: search, filters, sorting, paging, vehicle details with gallery, side-by-side comparison of up to 3 cars, saved cars and inquiries. Only `live` vehicles are visible to the public.
- **Purchase**: options (finance or cash, with a trade-in credit) → details → review and consent → document upload. Uploads are checked by file signature, limited to 10 MB and never served as public files. Then come staff verification and the lender decision. "Mark ready for agreement" is blocked until every prerequisite is met. After that the customer signs the agreement, schedules delivery (rescheduling closes 24 hours before handover), and the handover marks the vehicle sold.
- **Trade-in**: VIN decode → condition → submit. The appraiser can approve, ask for more information or decline. Offers at or above the threshold ($25,000 by default) go to a second reviewer, and nobody can approve their own escalation. The customer can accept (cash, or credit toward a car) or decline. Offers expire.
- **Staff tools**: overview, inventory list and editor (VIN decode, photo upload and ordering, publication checklist, conflict handling, a warning before leaving with unsaved changes), application review, appraisal decisions, user administration, audit history with CSV export, workspace settings and reports.

## Tests

```bash
cd server
npm run db:reset && npm test
```

The 17 integration tests run against a real PostgreSQL database. They cover the identical sign-in errors, staff needing MFA, customers getting 403 on every staff API (with each attempt audited), least-privilege roles, catalog visibility, audit-log immutability, optimistic locking, approval prerequisites, second-reviewer rules, step-up re-authentication with session revocation, and the inventory publishing checklist.

## Placeholders to replace before going live

- **Email and SMS**: notifications are saved and shown in the app. Password-reset and invitation links are printed to the console, and shown in the UI when `EXPOSE_DEV_TOKENS=true`. Connect a mail provider in `routes/auth.ts` and `routes/staff/users.ts`.
- **VIN decoding** (`services/vin.ts`) uses a small built-in table, and the **trade-in reference valuation** (`routes/staff/tradeins.ts`) is a rough formula. Swap both for licensed data providers.
- **Lender integration**: staff currently copy in the lender's decision by hand.
- **File storage**: uploads go to local disk (`UPLOAD_DIR`). Use object storage with malware scanning in production.
- Turn on `secure` cookies (automatic when `NODE_ENV=production`) and serve everything over HTTPS behind a proxy.
#   F 2 A - C a r s  
 