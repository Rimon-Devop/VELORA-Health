# Progress

- **Last update:** 26 December 2026
- **Repository:** Rimon-Devop/VELORA-Health
- **Branch:** `main`
- **Current commit:** the latest commit (`git log -1`)
- **Deployment:** the browser edition is live at <https://rimon-devop.github.io/VELORA-Health/>. The hosted version is not deployed

## Phases

| Phase                                           | State                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------ |
| 1. Visual foundation                            | Done                                                                           |
| 2. Public site                                  | Done                                                                           |
| 3. Data model and authorization                 | Done                                                                           |
| 4. Booking, moving, cancelling                  | Done                                                                           |
| 5. Staff operations                             | Done                                                                           |
| 6. Notification outbox, reporting, waiting list | Done. The optional n8n export was left out, see [decisions](DECISIONS.md)      |
| 7. Hardening and quality checks                 | Done locally and on GitHub. Checks on a live site wait for deployment          |
| 8. Portfolio handoff                            | Documents and screenshots done. The walkthrough video is planned, not recorded |

## Checks

All commands and results are in the [test report](TEST_REPORT.md). There are no known failing tests.

## Assets

All 22 supplied images decode and are in use as AVIF and WebP. A01 and A03 are 1408 × 1760 px, below the requested 1600 × 2000 px. They are sharp at the sizes used. Details are in the [asset register](asset-register.csv).

## Needs the owner

1. Optional: create a Cloudflare and a Supabase account for the hosted version, see [DEPLOYMENT.md](DEPLOYMENT.md).
2. Record the walkthrough from [WALKTHROUGH.md](WALKTHROUGH.md).
3. Optional: supply larger versions of A01 and A03.

## Next task

Measure performance on the live address. After deploying the hosted version, run the checks in step 4 of its guide. To continue locally:

```bash
npm ci && npm run db:start && npm run setup && npm run dev
```
