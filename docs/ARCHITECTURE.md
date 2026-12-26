# Architecture

```mermaid
flowchart LR
  B[Browser] -->|pages, images| A[Static assets<br/>built by Astro]
  B -->|/api/*| W[Cloudflare Worker<br/>src/worker.ts]
  W -->|velora_app role| P[(PostgreSQL<br/>schema velora)]
  W -->|staff password check| S[Supabase Auth]
  C[Cron, every 5 minutes] --> W
```

## Parts

| Path                                         | Role                                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `src/pages`, `src/components`, `src/layouts` | Static pages. Readable without JavaScript, except booking and staff screens                        |
| `src/features`                               | React islands: booking, managing, staff workspace, guided demo                                     |
| `src/data/catalog.ts`                        | The one source for services, practitioners and locations. `supabase/seed.sql` is generated from it |
| `src/server`                                 | Request handling: validation, cookies, rate limits, queries, error messages                        |
| `supabase/migrations`                        | Tables, constraints, row-level security and the functions that make every change                   |
| `src/worker.ts`                              | Entry point for requests and the scheduled job                                                     |

In development, `scripts/dev-api.mjs` serves the same API code inside Astro's dev server.

## Browser edition

For GitHub Pages the Worker and the database move into the visitor's browser:

```mermaid
flowchart LR
  B[Page] -->|message| S[Service worker<br/>src/browser/worker.ts]
  S --> H[src/server<br/>same API code]
  H -->|velora_app role| P[(PGlite: PostgreSQL in WebAssembly<br/>stored in IndexedDB)]
```

`scripts/build-pages.mjs` bundles `src/server` and swaps two modules: the `postgres` driver for `src/browser/postgres.ts`, and the cookies for `src/browser/cookies.ts`. The service worker applies the same migrations and seed, then switches to the restricted role. The five-minute job runs when the demo is used. Changing a migration gives visitors a new database.

## Workspaces

A workspace is the tenant boundary. A public visitor gets a `demo` workspace with 12 synthetic contacts, a week of history, three weeks of availability and about 30 appointments. It expires after 24 hours. Authorized staff share one `staff` workspace. The browser holds only a random token in an HttpOnly cookie; the database stores its SHA-256 hash.

The public staff simulation uses the visitor's own demo token. It never gives access to the authorized workspace.

## How a booking is made

1. The Worker validates the body and opens a transaction.
2. `velora.open_demo(hash, view)` turns the cookie into a workspace and role for this transaction only.
3. `velora.book_appointment(…)` checks the idempotency key, locks the slot, checks that it is open and in the future, and inserts the appointment, its history entry, the confirmation and the reminder together.
4. A partial unique index allows one live appointment per slot. If two requests race, the database refuses one, whatever the application does.
5. After the commit, the Worker processes the confirmation preview.

If the answer is lost, the browser repeats the request with the same key and receives the first result. Moving an appointment uses one transaction, so the old time is kept if the new one is gone.

## Appointment states

```mermaid
stateDiagram-v2
  [*] --> confirmed
  confirmed --> checked_in
  confirmed --> cancelled
  confirmed --> no_show
  checked_in --> completed
  completed --> [*]
  cancelled --> [*]
  no_show --> [*]
```

Staff actions send the version they saw. If someone else changed the appointment first, the action is refused and the screen shows the current state.

## Notification previews

Messages are rows in `notification_outbox`, written in the same transaction as the change that causes them. A worker claims due rows with `FOR UPDATE SKIP LOCKED` and a two-minute lease, renders the text and marks them `previewed`. A failure is retried after one and then four minutes. After three attempts it is `failed` and staff can retry it. There is no provider and no recipient address. One example confirmation fails on purpose so this can be seen.

## Time

Instants are stored in UTC. Schedules and everything on screen use Europe/Amsterdam. Slots are produced from local clock times, and daylight-saving changes are tested.
