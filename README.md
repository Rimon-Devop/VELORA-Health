# VELORA Health

An independent, fictional multi-specialty clinic: a public website with online booking, and the front-desk workspace that receives those bookings.

**This is a portfolio demonstration.** VELORA is not a real clinic. It gives no medical advice, sends no email or text messages, and stores no personal or health information. Every person, appointment and message is made up.

![VELORA home page](docs/screenshots/home-1440.webp)

| Booking                                                | Front desk                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| ![Choosing a time](docs/screenshots/booking-1440.webp) | ![Staff calendar](docs/screenshots/staff-calendar-1440.webp) |

## What it does

- **Public site:** services, practitioners, locations, visit information and FAQ, with filters that live in the address bar.
- **Booking:** four steps with real availability from PostgreSQL. A confirmation appears only after the booking is stored. Two people cannot get the same time.
- **Managing a booking:** move it, cancel it, read its history, or join a waiting list.
- **Staff workspace:** overview, calendar, queue, availability, contacts, notification activity and settings. Administrators, reception and read-only staff have different rights, enforced on the server.
- **Notification previews:** a transactional outbox with retries. It produces previews and never sends anything.
- **Private demo workspaces:** every visitor gets their own data for 24 hours and can reset or delete it.

Start with the guided demo at `/demo`.

## Built with

Astro 7 (static pages), React 19, TypeScript, a Cloudflare Worker for the API, and PostgreSQL 16 (Supabase-compatible). See [architecture](docs/ARCHITECTURE.md).

## Run it locally

You need Node.js 22.23.4 or newer, and either PostgreSQL 16 server binaries or Docker.

```bash
npm ci
npm run db:start   # or: docker compose up -d
npm run setup      # migrations, seed, .dev.vars and three local staff accounts
npm run dev        # http://localhost:4321
```

`npm run setup` can be repeated. It empties the local demo workspaces and leaves an existing `.dev.vars` alone. To see the local staff logins for `/staff/login`:

```bash
npm run setup -- --show-staff
```

To run the production build in the Workers runtime:

```bash
npm run build
npm run preview    # http://localhost:4399
```

Restart the preview after each build.

## Check it

| Command             | What it checks                                                                  |
| ------------------- | ------------------------------------------------------------------------------- |
| `npm run lint`      | ESLint                                                                          |
| `npm run check`     | Types in TypeScript and Astro files                                             |
| `npm run test:unit` | Time zones, catalogue and validation                                            |
| `npm run test:db`   | API and SQL against a real PostgreSQL, including simultaneous bookings          |
| `npm run test:e2e`  | Browser journeys, keyboard use, axe rules, links and layout widths. Build first |

The browser tests need Chromium: `npx playwright install chromium`. Results of the last full run are in the [test report](docs/TEST_REPORT.md).

## Deploy

Cloudflare Workers plus a PostgreSQL database. The steps are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). It is **not deployed yet**.

## Documents

[Progress](docs/PROGRESS.md) · [Decisions](docs/DECISIONS.md) · [Architecture](docs/ARCHITECTURE.md) · [Threat model](docs/THREAT_MODEL.md) · [Test report](docs/TEST_REPORT.md) · [Deployment](docs/DEPLOYMENT.md) · [Case study](docs/CASE_STUDY.md) · [Walkthrough](docs/WALKTHROUGH.md) · [Asset register](docs/asset-register.csv)

## Credits

Concept, design and development by Noor Sikder Rimon, Sikder Creative Agency. Photographs are generated images of fictional people and places, supplied by the owner. The Manrope and Cormorant Garamond fonts are used under the SIL Open Font License; see [licenses](licenses).
