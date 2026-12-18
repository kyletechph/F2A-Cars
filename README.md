# F2A Quality Cars

> **Example project.** A dealership website built for F2A Quality Cars (Timog, Quezon City). It starts empty: the owner adds real cars from the staff workspace. Optional demo data is included for trying it out.

A full-stack dealership website with two sides: a **customer portal** for finding, buying and trading in cars, and a separate **staff workspace**, protected by sign-in codes, for running the showroom.

**Built with**

```
client/   React 19 + TypeScript + Vite · React Router · TanStack Query
server/   Node.js + Express 5 + PostgreSQL · zod · bcrypt · TOTP (otplib)
```

## Features

**For customers**
- English / Tagalog switch on the browsing pages
- Messenger and call buttons on every car, "Price negotiable", and a full-screen photo viewer
- About and Location pages with the showroom address, hours and a Google Map (editable in Settings)
- Browse, search, filter and sort cars, with photo galleries and side-by-side comparison of up to 3 cars
- Save favourite cars and send inquiries
- My Garage: track purchases, trade-ins and notifications in one place
- Buy a car with financing or cash, upload documents, review and sign the agreement, and book delivery
- Trade in a car (VIN or chassis number), answer condition questions, then accept or decline the offer

**For staff**
- Overview dashboard with stats and a work queue
- Inventory management: add cars, upload photos, run the publishing checklist
- Customer inquiries inbox, so no "Inquire now" message gets lost
- Purchase approvals: verify documents and record lender decisions
- Trade-in appraisals, with a second reviewer required for large offers
- Staff invitations, roles and suspensions
- Audit history, workspace settings and reports

## Run it locally

You need **Node 20+** and **PostgreSQL 14+**. Use three terminals: one for the server, one for the client, and one for extra commands.

### 1. Create the database

Run this once. psql will ask for the password you gave the `postgres` user when you installed PostgreSQL.

**Windows (PowerShell):**
```powershell
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -c "CREATE ROLE f2a LOGIN PASSWORD 'f2a_dev_password';" -c "CREATE DATABASE f2a OWNER f2a;"
```

**macOS / Linux:**
```bash
createuser f2a --pwprompt          # password: f2a_dev_password
createdb f2a --owner f2a
```

If you'd rather use a different user or password, set `DATABASE_URL` in `server/.env`.

### 2. Start the API (terminal 1, http://localhost:4000)

```bash
cd server
npm install
npm run db:reset                   # creates an empty database (deletes anything already in it)
npm run admin:create -- you@example.com "Your Name"
npm run dev                        # leave this running
```

`admin:create` prints a link. Open it to set your admin password.

`server/.env` is optional. To use it, copy `.env.example` to `.env` (on Windows: `Copy-Item .env.example .env`) and edit it.

### 3. Start the website (terminal 2, http://localhost:5173)

```bash
cd client
npm install
npm run dev                        # leave this running
```

Open **http://localhost:5173** in your browser.

## Adding your cars

1. Sign in with your admin account. For the 6-digit code, run `npm run mfa:code -- you@example.com` in terminal 3, or scan the QR code with an authenticator app when you set up the account.
2. Go to **Inventory → Add vehicle** and fill in the details. Prices are in pesos (₱) and mileage in km. A 17-character VIN or a chassis number (like `NZE141-1234567`) both work.
3. Click **Create draft**, then **Send to inspection** and **Mark inspection passed**.
4. Upload at least 3 photos. The first one becomes the cover.
5. Click **Publish listing**. The car now appears on the public site.

## Demo data (optional)

To try the site with sample cars and accounts, run `npm run db:demo` in the `server` folder. **This replaces everything in the database**, so don't use it once you've added real cars. Every demo account uses the password **`F2A-demo-2026!`**.

| Account | Role | What to try |
|---|---|---|
| `alex.morgan@email.com` | Customer | Application CL-2048, trade-in CL-T1082, saved cars |
| `priya.shah@email.com` | Customer | CL-2047 (documents needed), trade-in offer CL-T1081 |
| `avery.martin@email.com` | Customer | CL-2045, approved and ready for agreement and delivery |
| `jordan@f2acars.com` | Administrator | Full access |
| `taylor@f2acars.com` | Appraisal reviewer | Trade-in decisions |
| `casey@f2acars.com` | Inventory manager | Listings and publishing |
| `drew@f2acars.com` | Inventory manager | Suspended, so sign-in fails |

**Staff sign-in asks for a 6-digit code.** You don't need an authenticator app. In terminal 3, run:

```bash
cd server
npm run mfa:code -- jordan@f2acars.com
```

Swap in the email you're signing in with. Each code changes every 30 seconds.

## How it works

### Customer portal and staff workspace are kept apart

- **Separate routes and layouts.** `PortalLayout` serves `/`, `/inventory` and `/garage/...`. The staff workspace lives under `/staff/*` with its own `StaffLayout`, and is loaded with `lazy()` so customers never download staff code.
- **Client route guards** (`client/src/auth/guards.tsx`): `RequireCustomer`, `RequireStaff`, `RequirePermission` and `GuestOnly`. A customer who opens a staff page sees a "This space is for staff" screen with no staff content.
- **The server enforces the rules too** (`server/src/middleware/auth.ts`). Every `/api/staff/*` route requires a signed-in active staff account that has entered its code, and each route checks that role's permissions. `/api/me/*` accepts customer accounts only. Blocked attempts are written to the audit log.

### Roles (`server/src/auth/permissions.ts`)

| Permission | Inventory manager | Appraisal reviewer | Administrator |
|---|:-:|:-:|:-:|
| View, edit and publish inventory | ✓ | view only | ✓ |
| Trade-in decisions | | ✓ | ✓ |
| Purchase applications and documents | | | ✓ |
| Staff access, audit log, settings | | | ✓ |
| Reports | ✓ | ✓ | ✓ |

### Sign-in and security

- Sessions are stored in httpOnly cookies. The database keeps only a hash of each session token, so any session can be ended from the server.
- Staff sign in in two steps: the password alone unlocks nothing until a valid 6-digit code is entered. Staff sessions also end after a period of inactivity and after a maximum length.
- Sign-in, codes, password resets and invitations are rate-limited. An unknown email and a wrong password show the same message.
- Every request that changes data must include an `X-Requested-With` header and come from an allowed origin, to protect against cross-site request forgery.
- New staff join by invitation: they set a password, add the account to an authenticator app and enter a code.
- Changing someone's role, suspending them, or editing security settings asks for a fresh code, and role changes and suspensions sign the person out everywhere.

### Database (`server/src/db/migrations/001_init.sql`)

- `users`: customers and staff, with roles, account status and code secrets.
- `vehicles`: listings that move through `draft → inspection → draft → live → reserved → sold` (or `archived`), with an internal cost and a version number so two people can't overwrite each other's edits.
- `applications`: purchases and trade-ins in one table, each with its own steps.
- `audit_logs`: **append-only**. The database itself refuses any attempt to edit or delete entries.
- Supporting tables: `sessions`, `password_resets`, `staff_invitations`, `documents`, `deliveries`, `application_events`, `saved_vehicles`, `inquiries`, `notifications`, `workspace_settings`.

### Every staff change is logged

Each staff action writes its audit entry in the same database transaction as the change itself, recording the before and after values with passwords and codes removed. A backup check logs any staff change that somehow finishes without an entry, and the tests confirm that backup never actually has to step in. Viewing a customer's document and running exports are logged too.

## Tests

Tests use their own database, `f2a_test`, which is wiped and filled with demo data on every run, so your real cars are never touched. Create it once (Windows: run it through `psql.exe` like in step 1):

```sql
CREATE DATABASE f2a_test OWNER f2a;
```

Then:

```bash
cd server
npm test
```

There are 28 tests, and they run against that real PostgreSQL database. They cover a full purchase from application to handover, agreement signing, trade-ins (including chassis numbers and one-time use of credit), staff invitations with code setup, password reset, inquiries, live-listing protection, rate limits that can't be dodged with a fake IP, the audit log being uneditable, approval rules that can't be skipped, and that customers are blocked from every staff API.

## Before you put it online

- Set `NODE_ENV=production`. This turns on secure cookies and blocks the dev reset commands.
- Keep `EXPOSE_DEV_TOKENS` off. When it's on, anyone who knows an email address can reset that account's password.
- Set `TRUST_PROXY=1` if the API runs behind a host or proxy (Render, Railway, Nginx), and `CLIENT_ORIGIN` to the website's real address.
- Serve everything over HTTPS, back up the database, and keep the upload folder on storage that survives restarts.

## Not included in this demo

This is an example project, so a few parts are simplified:

- **Email and SMS** aren't sent. Notifications appear in the app, and password-reset and invitation links are printed in the server terminal.
- **VIN lookup** only recognises a few models, and **trade-in valuations** use a simple formula instead of real market data.
- **Lender decisions** are entered by staff by hand.
- **Uploaded files** are saved to the local disk.
- **HTTPS**: secure cookies switch on automatically when `NODE_ENV=production`.
