/**
 * Tests run against a separate database (f2a_test by default), never your real one.
 * It is wiped and refilled with demo data before every run.
 *
 * Create it once:  CREATE DATABASE f2a_test OWNER f2a;
 */
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://f2a:f2a_dev_password@localhost:5432/f2a_test';
// Tests read reset/invite links from responses instead of email, and sign in far more often than a person would.
process.env.EXPOSE_DEV_TOKENS = 'true';
process.env.AUTH_RATE_LIMIT_SCALE = '50';

const { resetSchema, seed } = await import('../src/db/seed.js');
const { migrate } = await import('../src/db/migrate.js');
await resetSchema();
await migrate();
const log = console.log;
console.log = () => undefined; // keep the seed's messages out of the test report
await seed();
console.log = log;
