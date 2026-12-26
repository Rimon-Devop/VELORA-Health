# Deployment

**Status: not deployed.** The Worker bundle was built and run locally in the Workers runtime. No Cloudflare or Supabase account was available, so the steps below have not been run against either service.

Both services have free plans. Check their current limits first, in particular CPU time per request on Workers Free.

## 1. Database

1. Create a Supabase project, or use another PostgreSQL 16 database that offers the `btree_gist` extension.
2. Apply the schema and seed from your own machine with the administrator connection:

```bash
DATABASE_ADMIN_URL='postgres://…' npm run db:migrate
```

3. Give the application role a password in the SQL editor. Use a long random value:

```sql
alter role velora_app login password '…';
```

4. Build the Worker's connection string from the **transaction pooler** address (port 6543). On Supabase the user name is `velora_app.<project-ref>`. Add `?sslmode=require`.

Do not add the `velora` schema to the exposed schemas of the Data API.

## 2. Worker

```bash
npx wrangler login
```

```bash
npx wrangler secret put DATABASE_URL
```

```bash
npx wrangler secret put RATE_LIMIT_SALT
```

Use `openssl rand -hex 24` for the salt. Do not set `LOCAL_STAFF_USERS` or `RATE_LIMIT_SCALE` in production.

Then build with the public address and deploy:

```bash
PUBLIC_SITE_URL=https://your-address npm run build
```

```bash
npx wrangler deploy
```

The five-minute scheduled job is part of `wrangler.jsonc`.

## 3. Authorized staff (optional)

1. In Supabase Auth, switch off public sign-ups and create a user with a strong password.
2. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` with `wrangler secret put`.
3. Give the user a role:

```bash
DATABASE_ADMIN_URL='postgres://…' npm run staff:add -- <auth-user-uuid> admin "Display name"
```

Without these settings `/staff/login` refuses every login and the public demo keeps working.

## 4. Check the result

- `/api/health` answers `{"ok":true}`.
- Book, move and cancel an appointment, then follow `/demo` to the end.
- Open the same reference in a private window. It must not be found.
- Response headers contain the entries of `public/_headers`.
- After ten minutes the Worker log shows a `maintenance` line without errors.
- Sign in as each role that you created.

## Going back

`npx wrangler rollback` restores the previous Worker version. Migrations only move forward: add a new file, never edit an applied one. The runner refuses an edited migration.

## GitHub Pages

Pages can host only the static part. Booking and the staff workspace need the Worker and the database, so it is not a suitable host for this project.
