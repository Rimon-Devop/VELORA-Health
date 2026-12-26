import { handle } from '@astrojs/cloudflare/handler';
import { handleApi } from './server/api';
import { connect } from './server/db';
import type { Env } from './server/env';
import { runScheduled } from './server/notifications';

export default {
  fetch(request, env, context) {
    if (new URL(request.url).pathname.startsWith('/api/')) {
      return handleApi(request, env, (work) => context.waitUntil(work));
    }
    return handle(request, env as never, context);
  },
  async scheduled(_event, env) {
    if (!env.DATABASE_URL) return;
    const sql = connect(env.DATABASE_URL);
    try {
      console.log(JSON.stringify({ job: 'maintenance', ...(await runScheduled(sql)) }));
    } finally {
      await sql.end({ timeout: 2 });
    }
  },
} satisfies ExportedHandler<Env>;
