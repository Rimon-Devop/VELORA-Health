/**
 * Builds the browser edition for a static host into dist-pages: the Astro pages plus
 * a service worker that runs the API and PostgreSQL (PGlite) inside the browser.
 *
 *   BASE_PATH=/VELORA-Health PUBLIC_SITE_URL=https://rimon-devop.github.io npm run build:pages
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const base = process.env.BASE_PATH ?? '/VELORA-Health';
const site = process.env.PUBLIC_SITE_URL ?? 'https://rimon-devop.github.io';
const out = 'dist-pages';

execFileSync('npx', ['astro', 'build', '--outDir', out], {
  stdio: 'inherit',
  env: { ...process.env, BASE_PATH: base, PUBLIC_SITE_URL: site, PUBLIC_BROWSER_DATABASE: 'true' },
});

const migrations = 'supabase/migrations';
const sql = [
  ...readdirSync(migrations)
    .sort()
    .map((name) => path.join(migrations, name)),
  'supabase/seed.sql',
]
  .map((name) => readFileSync(name, 'utf8'))
  .join('\n');
const schemaId = createHash('sha256').update(sql).digest('hex').slice(0, 12);

await build({
  entryPoints: ['src/browser/worker.ts'],
  outfile: `${out}/database-worker.js`,
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  // PGlite uses this only to find files that worker.ts already passes to it.
  define: { 'import.meta.url': 'self.location.href' },
  external: ['fs', 'fs/promises', 'node:module', 'stream', 'stream/promises', 'util', 'zlib'],
  logLevel: 'warning',
  plugins: [
    {
      name: 'velora-browser-edition',
      setup(tools) {
        tools.onResolve({ filter: /^postgres$/ }, () => ({ path: path.resolve('src/browser/postgres.ts') }));
        tools.onResolve({ filter: /^\.\/cookies$/ }, () => ({
          path: path.resolve('src/browser/cookies.ts'),
        }));
        tools.onResolve({ filter: /^velora:schema$/ }, () => ({ path: 'schema', namespace: 'velora' }));
        tools.onLoad({ filter: /.*/, namespace: 'velora' }, () => ({
          contents: `export const SCHEMA = ${JSON.stringify(sql)}; export const SCHEMA_ID = '${schemaId}';`,
        }));
      },
    },
  ],
});

const from = 'node_modules/@electric-sql/pglite/dist';
mkdirSync(`${out}/database`, { recursive: true });
for (const name of ['pglite.wasm', 'initdb.wasm', 'pglite.data']) {
  writeFileSync(`${out}/database/${name}.gz`, gzipSync(readFileSync(`${from}/${name}`), { level: 9 }));
}
copyFileSync(`${from}/btree_gist.tar.gz`, `${out}/database/btree_gist.tar.gz`);
writeFileSync(`${out}/.nojekyll`, '');
rmSync(`${out}/_headers`); // A Cloudflare file that GitHub Pages would only show as text.

// A link without the base path would leave the site, so refuse to publish one.
const pages = readdirSync(out, { recursive: true }).filter((name) => String(name).endsWith('.html'));
for (const page of pages) {
  const html = readFileSync(path.join(out, String(page)), 'utf8');
  for (const [, target] of html.matchAll(/\s(?:href|src|action)="(\/[^"]*)"/g)) {
    if (target !== base && !target.startsWith(`${base}/`)) throw new Error(`${page} links to ${target}`);
  }
}
console.log(`Browser edition ready in ${out}: ${pages.length} pages, base path ${base || '/'}`);
