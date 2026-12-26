# Test report

Last full local run: 26 December 2026, Linux container, Node.js 22.24.0, PostgreSQL 16, Chromium from Playwright 1.63.0. The browser tests use the production build in the Workers runtime (`wrangler dev`) with a real database.

The same checks run on GitHub for every push: [workflow runs](https://github.com/Rimon-Devop/VELORA-Health/actions). They start from a clean checkout and add Firefox and WebKit.

## Results

| Check                           | Command                            | Result                                                                                                            |
| ------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Lint                            | `npm run lint`                     | No findings                                                                                                       |
| Types                           | `npm run check`                    | 0 errors, 0 warnings                                                                                              |
| Production build                | `npm run build`                    | 38 pages                                                                                                          |
| Unit                            | `npm run test:unit`                | 8 of 8 passed                                                                                                     |
| API and SQL on PostgreSQL       | `npm run test:db`                  | 38 of 38 passed                                                                                                   |
| Browser, 1440 and 390 px        | `npm run test:e2e`                 | 58 of 58 passed                                                                                                   |
| Browser edition, Chromium       | `npm run test:pages`               | 46 of 46 passed                                                                                                   |
| Firefox and WebKit journeys     | GitHub workflow                    | 23 of 23 passed in each, [run 51895305749](https://github.com/Rimon-Devop/VELORA-Health/actions/runs/51895305749) |
| Clean checkout                  | `npm ci`, build, types, lint, unit | Passed locally and on GitHub                                                                                      |
| Known vulnerabilities           | `npm audit`                        | 0 found                                                                                                           |
| Secrets in the full Git history | Pattern search                     | Only placeholders and local test values                                                                           |

## What the tests cover

- **Booking:** ten simultaneous requests for one time give one booking and nine refusals. A repeated request returns the first booking. A failed move keeps the old time. One profile cannot have two appointments at once.
- **Access:** other workspaces cannot be read or changed. Admin, reception and read-only rights are enforced on the server. The database role has no direct writes. Row-level security is on for every table. Sessions end on sign-out.
- **Notifications:** retries, the lease, two workers at once, and waiting-list offers.
- **Time:** clinic time zone and both daylight-saving changes.
- **Journeys:** book, check in, complete and view again; move and cancel; waiting list; reset; schedule changes; each staff role.
- **Failures:** lost response, time taken by another tab, unavailable backend, expired session, offline staff screen.
- **Accessibility:** axe rules for WCAG 2.2 A and AA plus best practices on every page, booking step and staff screen. A whole booking with the keyboard. Focus after each step and after closing a dialog.
- **Layout:** no sideways scrolling at 320, 390, 768 and 1440 px on every public page, and at 390 and 1440 px on every staff screen.
- **Links:** every internal link and asset on every page.
- **Without JavaScript:** public pages stay readable.

The browser edition runs the same tests, except the 9 that need HTTP responses, cookies or staff accounts. It adds five: bookings survive a restart of the database, a damaged database is replaced, a failed database download shows an error and can be retried, information pages do not download the database, and the privacy and staff pages describe this edition.

## Checked by hand

- Screenshots of all main screens at 1440, 768 and 390 px, compared with the approved design.
- 200% zoom (720 px) and 200% text size at 1280 px on 14 screens: no sideways scrolling.
- Database stopped while the Worker ran: 503 with a public message, and recovery after it returned.
- The scheduled job, triggered by hand in the local Workers runtime.
- Local rate limiting answered 429 after repeated test runs.

- The live GitHub Pages site, 26 December 2026, Chromium at desktop and emulated phone size: a booking was made and appeared in the staff simulation, 12 more pages opened, and there were no errors. The first times appeared after about 6 seconds, including the database download.

## Performance in the lab

Median of two runs, cache off, local server. These are not measurements of a deployed site. “Interaction” is the slowest tested event, an indication for INP.

| Page           | Phone: LCP / layout shift / interaction | Desktop: LCP / layout shift / interaction |
| -------------- | --------------------------------------- | ----------------------------------------- |
| Home           | 808 ms / 0.000 / not measured           | 116 ms / 0.000 / not measured             |
| Practitioners  | 744 ms / 0.000 / 24 ms                  | 108 ms / 0.000 / 16 ms                    |
| Booking        | 640 ms / 0.025 / 32 ms                  | 84 ms / 0.000 / 16 ms                     |
| Staff overview | 1764 ms / 0.000 / not measured          | 60 ms / 0.000 / not measured              |

Phone means 390 px, four times slower CPU, 1.6 Mbit/s and 150 ms delay.

## Found and fixed

| Problem                                                                             | Found by                |
| ----------------------------------------------------------------------------------- | ----------------------- |
| The waiting list moved when the times arrived, so a click could miss it             | GitHub run              |
| Two staff changes in quick succession could use an outdated version and be refused  | GitHub run              |
| The review step could briefly hold a time the visitor had already lost              | Browser test            |
| Signing in before the script had loaded could submit the password in the address    | Browser test            |
| A database that could not be reached gave 500 instead of 503 in the Workers runtime | Stopping the database   |
| An offline staff screen looked like an empty week                                   | Manual check            |
| Layout moved while the filters and the booking form loaded                          | Performance measurement |
| Links and buttons had names that did not match their visible text                   | axe                     |

## Not tested

- The hosted version on Cloudflare and Supabase, or production load.
- Supabase Auth and the Supabase pooler. The login call was tested with a simulated answer.
- A screen reader, people who use assistive technology, or a physical phone.
- An independent security or accessibility review.
