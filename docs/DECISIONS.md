# Decisions

Short records of choices that are not obvious from the code.

1. **Static pages plus one Worker.** Astro builds HTML; Wrangler bundles the API. An Astro server adapter was tried and removed: with only static pages it left the API out of its output.
2. **Business rules in PostgreSQL.** Booking, moving, status changes and schedule edits are database functions. Constraints then hold even with several Workers, and the application role needs no write rights.
3. **A private schema instead of Supabase's Data API.** The browser never talks to the database. This leaves one place for validation, limits and error messages.
4. **Own opaque sessions for staff.** Supabase Auth checks the password. Its tokens are discarded and VELORA issues its own session, so signing out takes effect at once.
5. **Private workspace per visitor.** Visitors cannot see or damage each other's data, and the staff simulation needs no shared password.
6. **Synthetic profiles instead of a patient form.** The demo cannot collect a real name, even by accident.
7. **The address bar holds selections.** Reload, back and shared links work. The booking reference sits after `#`, so it is not sent to a server or in a referrer.
8. **The catalogue is part of the build.** The planned `/api/catalog/*` routes were left out. The same file generates the pages and the database seed.
9. **Waiting-list offers do not hold a time.** The offer says so. Holding it would block bookings for a visitor who may never return.
10. **Previews, not messages.** The outbox, retries and lease are real. Sending is left out on purpose, and the interface says so.
11. **The n8n export was not built.** It was optional. A public webhook would add an outgoing channel that the demo has no safe use for. The outbox is the place to connect one later.
12. **Reporting as tables.** The numbers are few and exact values matter more than a shape.
13. **Not indexed by default.** `PUBLIC_ALLOW_INDEXING=true` at build time opens the public pages. Booking and staff screens stay closed.
14. **Early check-in in the simulation only.** Visitors can follow a future booking to the end. Authorized staff can check in only on the day.
15. **Default profile without example bookings.** Otherwise a visitor's first choice could clash with a random example.
16. **Overrides for `css-select`, `css-what` and `domutils`.** They are used only by an SVG optimizer in the build. The overrides replace versions with known advisories. Remove them when `svgo` updates.
17. **A browser edition for GitHub Pages.** Pages cannot run a server. Instead of a mock, the real API code and migrations run on PGlite in a service worker, which all tabs share. Three small files replace the database driver, the cookies and the transport.
18. **Built files in the root folder.** The published site is committed, so what is online can be read in the repository. A script writes and removes these files, CI compares them with the source, and the Pages workflow uploads only them. Publishing from the branch, `main` and `/ (root)`, works as well.
