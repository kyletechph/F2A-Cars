/**
 * Creates an administrator invitation and prints its link.
 *
 *   npm run admin:create -- owner@example.com "Full Name"
 *
 * Open the link to set a password and set up two-step sign-in. Use this for the
 * first account on an empty database; after that, invite staff from Users & access.
 */
import { config } from '../config.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { migrate } from './migrate.js';
import { one, pool, query, transaction } from './pool.js';

const [email, ...nameParts] = process.argv.slice(2);
const fullName = nameParts.join(' ').trim();
if (!email || !email.includes('@') || !fullName) {
  console.error('Usage: npm run admin:create -- owner@example.com "Full Name"');
  process.exit(1);
}

await migrate();
const [firstName, ...rest] = fullName.split(/\s+/);
const token = randomToken();

try {
  await transaction(async (db) => {
    const existing = await one('SELECT role, status FROM users WHERE email = $1', [email.toLowerCase()], db);
    if (existing) throw new Error(`An account for ${email} already exists (${existing.role}, ${existing.status}).`);
    const user = await one(
      `INSERT INTO users (email, first_name, last_name, role, status) VALUES ($1, $2, $3, 'administrator', 'invited') RETURNING id`,
      [email.toLowerCase(), firstName, rest.join(' ') || '—'],
      db,
    );
    await query(
      `INSERT INTO staff_invitations (user_id, token_hash, role, invited_by, expires_at, note) VALUES ($1, $2, 'administrator', $1, $3, 'Created from the command line')`,
      [user.id, sha256(token), new Date(Date.now() + config.inviteHours * 3_600_000)],
      db,
    );
    await query(
      `INSERT INTO audit_logs (actor_label, action, resource_type, resource_id, resource_label, after_state) VALUES ('Command line', 'Administrator invitation created', 'user', $1, $2, $3)`,
      [user.id, fullName, JSON.stringify({ email: email.toLowerCase(), role: 'Administrator' })],
      db,
    );
  });
  console.log(`\nAdministrator invitation created for ${fullName} <${email}>.`);
  console.log(`Open this link within ${config.inviteHours} hours to set your password:\n`);
  console.log(`  ${config.clientOrigin}/staff/invite/${token}\n`);
  console.log(`When it asks for a 6-digit code, run:  npm run mfa:code -- ${email}`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
