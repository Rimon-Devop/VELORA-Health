/// <reference lib="webworker" />
import { PGlite, type Extension } from '@electric-sql/pglite';
import { SCHEMA, SCHEMA_ID } from 'velora:schema';
import { handleApi } from '../server/api';
import { connect } from '../server/db';
import { runScheduled } from '../server/notifications';
import { loadCookies, savedCookies } from './cookies';
import type { ApiCall, ApiReply } from './messages';
import { setDatabase } from './postgres';

/**
 * The browser edition: the same API code and the same SQL as the hosted version,
 * running in a service worker with PostgreSQL compiled to WebAssembly. It exists
 * so that a static host such as GitHub Pages can show the complete demo.
 * All data stays in the visitor's browser.
 */
const worker = self as unknown as ServiceWorkerGlobalScope;
const file = (name: string) => new URL(`database/${name}`, worker.registration.scope);
const JOB_INTERVAL = 5 * 60_000;
const env = { DATABASE_URL: 'browser', RATE_LIMIT_SALT: 'browser', RATE_LIMIT_SCALE: '10' };

async function unpack(name: string, type: string) {
  const response = await fetch(file(`${name}.gz`));
  if (!response.ok || !response.body) throw new Error(`Could not download ${name}`);
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream, { headers: { 'content-type': type } });
}
const program = async (name: string) => WebAssembly.compileStreaming(await unpack(name, 'application/wasm'));

/** A changed schema gets a new database. Earlier ones hold only expired demo data. */
async function removeOldDatabases() {
  for (const { name } of (await indexedDB.databases?.()) ?? []) {
    if (name?.includes('velora-') && !name.endsWith(SCHEMA_ID)) indexedDB.deleteDatabase(name);
  }
}

async function open() {
  const [main, setup, files] = await Promise.all([
    program('pglite.wasm'),
    program('initdb.wasm'),
    unpack('pglite.data', 'application/octet-stream').then((response) => response.blob()),
  ]);
  const gist: Extension = {
    name: 'btree_gist',
    setup: async () => ({ bundlePath: file('btree_gist.tar.gz') }),
  };
  const db = await PGlite.create({
    dataDir: `idb://velora-${SCHEMA_ID}`,
    pgliteWasmModule: main,
    initdbWasmModule: setup,
    fsBundle: files,
    extensions: { btree_gist: gist },
  });
  const existing = await db.query<{ found: boolean }>(
    `select to_regclass('public.browser_state') is not null as found`,
  );
  if (!existing.rows[0]?.found) {
    await db.transaction(async (tx) => {
      await tx.exec(SCHEMA);
      await tx.exec(`
        create table public.browser_state (id int primary key, cookies jsonb not null);
        insert into public.browser_state values (1, '{}');
        grant select, update on public.browser_state to velora_app;`);
    });
  }
  // From here on the same restricted role as in the hosted version.
  await db.exec('set role velora_app');
  const state = await db.query<{ cookies: Record<string, string> }>(
    'select cookies from public.browser_state',
  );
  loadCookies(state.rows[0]?.cookies ?? {});
  setDatabase(db);
  void removeOldDatabases();
  return db;
}

let opening: ReturnType<typeof open> | null = null;
let lastJob = 0;

async function answer(call: ApiCall): Promise<ApiReply> {
  // A failed start, for example a lost connection during the download, can be tried again.
  opening ??= open().catch((error: unknown) => {
    opening = null;
    throw error;
  });
  const db = await opening;
  if (Date.now() - lastJob > JOB_INTERVAL) {
    lastJob = Date.now();
    await runScheduled(connect(env.DATABASE_URL));
  }
  const before = JSON.stringify(savedCookies());
  const url = new URL(`/api${call.path}`, worker.location.origin);
  const headers = new Headers({ 'x-velora-mode': call.mode, 'content-type': 'application/json' });
  // A real Request would drop the Origin header, so only the parts that the API reads are given.
  const request = {
    method: call.method,
    url: url.href,
    headers: { get: (name: string) => (name === 'origin' ? url.origin : headers.get(name)) },
    text: async () => call.body ?? '',
  } as unknown as Request;
  const response = await handleApi(request, env);
  if (JSON.stringify(savedCookies()) !== before) {
    await db.query('update public.browser_state set cookies = $1', [savedCookies()]);
  }
  return { status: response.status, data: await response.json() };
}

const failed = (error: unknown): ApiReply => {
  console.warn('The browser database could not answer', error);
  const message = 'The demo database could not start in this browser. Check your connection and try again.';
  return { status: 503, data: { error: { code: 'SERVICE_UNAVAILABLE', message } } };
};

worker.addEventListener('install', () => void worker.skipWaiting());
worker.addEventListener('activate', (event) => event.waitUntil(worker.clients.claim()));
worker.addEventListener('message', (event) => {
  const port = event.ports[0];
  if (!port) return;
  event.waitUntil(
    answer(event.data as ApiCall)
      .catch(failed)
      .then((reply) => port.postMessage(reply)),
  );
});
