import type { ExecutionContext, Fetcher, ScheduledController } from '@cloudflare/workers-types/index';
import { handleApi } from './server/api';
import { connect } from './server/db';
import type { Env } from './server/env';
import { runScheduled } from './server/notifications';

type WorkerEnv = Env & { ASSETS: Fetcher };

export default {
  async fetch(request: Request, env: WorkerEnv, context: ExecutionContext) {
    if (new URL(request.url).pathname.startsWith('/api/')) {
      return handleApi(request, env, (work) => context.waitUntil(work));
    }
    // Static pages are normally served before the Worker runs. This covers the 404 page.
    return env.ASSETS.fetch(request.url);
  },
  async scheduled(_event: ScheduledController, env: WorkerEnv) {
    if (!env.DATABASE_URL) return;
    const sql = connect(env.DATABASE_URL);
    try {
      console.log(JSON.stringify({ job: 'maintenance', ...(await runScheduled(sql)) }));
    } finally {
      await sql.end({ timeout: 2 });
    }
  },
};
