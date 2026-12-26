/**
 * Applies supabase/migrations in order, then the seed.
 *
 *   DATABASE_ADMIN_URL=postgres://… npm run db:migrate
 *
 * Applied files are recorded with a checksum. An edited migration is refused.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

export async function migrate(url: string, log: (line: string) => void = console.log) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`create table if not exists public.velora_migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())`;
    await sql`alter table public.velora_migrations enable row level security`;
    const applied = new Map(
      (await sql`select name, checksum from public.velora_migrations`).map((row) => [row.name, row.checksum]),
    );
    const dir = path.resolve('supabase/migrations');
    for (const name of readdirSync(dir)
      .filter((file) => file.endsWith('.sql'))
      .sort()) {
      const text = readFileSync(path.join(dir, name), 'utf8');
      const checksum = createHash('sha256').update(text).digest('hex');
      if (applied.has(name)) {
        if (applied.get(name) !== checksum) throw new Error(`${name} changed after it was applied`);
        continue;
      }
      await sql.begin(async (tx) => {
        await tx.unsafe(text);
        await tx`insert into public.velora_migrations (name, checksum) values (${name}, ${checksum})`;
      });
      log(`applied ${name}`);
    }
    await sql.unsafe(readFileSync(path.resolve('supabase/seed.sql'), 'utf8'));
    log('seed up to date');
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith('migrate.ts')) {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) {
    console.error('Set DATABASE_ADMIN_URL to an administrator connection string.');
    process.exit(1);
  }
  await migrate(url);
}
