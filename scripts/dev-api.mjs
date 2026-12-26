import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/**
 * Serves /api from the same code as the Worker during `astro dev`, with settings
 * from .dev.vars. Builds and deployments do not use this plugin.
 * @returns {import('vite').Plugin}
 */
export function devApi() {
  return {
    name: 'velora-dev-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (incoming, outgoing, next) => {
        if (!incoming.url?.startsWith('/api/')) return next();
        try {
          const env = existsSync('.dev.vars') ? parseEnv(readFileSync('.dev.vars', 'utf8')) : {};
          const { handleApi } = await server.ssrLoadModule('/src/server/api.ts');
          const chunks = [];
          for await (const chunk of incoming) chunks.push(chunk);
          const headers = new Headers();
          for (const [name, value] of Object.entries(incoming.headers)) headers.set(name, String(value));
          const response = await handleApi(
            new Request(`http://${incoming.headers.host}${incoming.url}`, {
              method: incoming.method,
              headers,
              ...(chunks.length > 0 && { body: Buffer.concat(chunks) }),
            }),
            env,
          );
          outgoing.writeHead(response.status, Object.fromEntries(response.headers));
          outgoing.end(await response.text());
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
