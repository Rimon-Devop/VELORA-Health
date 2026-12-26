/**
 * One-step local setup: database, migrations, seed, .dev.vars and three staff
 * accounts with random passwords. Safe to run again; it empties local demo workspaces.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import postgres from 'postgres';
import { migrate } from './migrate';
import { addStaff } from './staff';

const DATABASE = process.env.VELORA_DB_NAME ?? 'velora_dev';
const root = new URL(process.env.LOCAL_ADMIN_URL ?? 'postgres://postgres:postgres@127.0.0.1:54329/postgres');
if (!['127.0.0.1', 'localhost'].includes(root.hostname))
  throw new Error('This script only touches a local database.');
const admin = new URL(root);
admin.pathname = `/${DATABASE}`;

const server = postgres(root.href, { max: 1, onnotice: () => {} });
const [found] = await server`select 1 from pg_database where datname = ${DATABASE}`;
if (!found) await server`create database ${server(DATABASE)}`;
await server.end();
await migrate(admin.href);

if (existsSync('.dev.vars')) {
  console.log('.dev.vars already exists and was left alone');
} else {
  const app = new URL(admin);
  app.username = 'velora_app';
  app.password = randomBytes(18).toString('base64url');
  const users = ['admin', 'reception', 'viewer'].map((role) => ({
    id: randomUUID(),
    email: `${role}@velora.example`,
    password: randomBytes(12).toString('base64url'),
  }));
  writeFileSync(
    '.dev.vars',
    [
      '# Local development only. Ignored by git.',
      `DATABASE_URL="${app.href}"`,
      `RATE_LIMIT_SALT="${randomBytes(24).toString('hex')}"`,
      `RATE_LIMIT_SCALE="100"`,
      `LOCAL_STAFF_USERS='${JSON.stringify(users)}'`,
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  console.log('Wrote .dev.vars. Local staff passwords are in LOCAL_STAFF_USERS.');
}

// Bring the database in line with .dev.vars, also after it was dropped and created again.
const settings = parseEnv(readFileSync('.dev.vars', 'utf8'));
const password = decodeURIComponent(new URL(settings.DATABASE_URL!).password);
if (!/^[\w-]+$/.test(password))
  throw new Error('The database password in .dev.vars has unexpected characters.');
const db = postgres(admin.href, { max: 1 });
await db.unsafe(`alter role velora_app login password '${password}'`);
// Start clean: demo workspaces and rate-limit counters from earlier local runs.
await db`delete from velora.workspaces where kind = 'demo'`;
await db`truncate velora.rate_limits`;
await db.end();
for (const user of JSON.parse(settings.LOCAL_STAFF_USERS ?? '[]') as { id: string; email: string }[]) {
  const role = user.email.split('@')[0]!;
  await addStaff(admin.href, user.id, role, `Local ${role}`);
}
if (process.argv.includes('--show-staff')) console.log(settings.LOCAL_STAFF_USERS);
