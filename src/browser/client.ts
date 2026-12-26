import { link } from '@/lib/url';
import type { ApiCall, ApiReply } from './messages';

let starting: Promise<ServiceWorker> | null = null;

async function start(): Promise<ServiceWorker> {
  if (!('serviceWorker' in navigator)) throw new Error('No service worker support');
  const registration = await navigator.serviceWorker.register(link('/database-worker.js'));
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  if (!worker) throw new Error('The service worker did not start');
  if (worker.state === 'activated') return worker;
  await new Promise<void>((resolve, reject) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve();
      if (worker.state === 'redundant') reject(new Error('The service worker was replaced'));
    });
  });
  return worker;
}

/** Sends one API call to the database that runs in this browser. */
export async function askBrowserDatabase(call: ApiCall, signal: AbortSignal): Promise<ApiReply> {
  starting ??= start().catch((error: unknown) => {
    starting = null;
    throw error;
  });
  let worker = await starting;
  if (worker.state === 'redundant') {
    starting = null;
    worker = await (starting = start());
  }
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (event) => resolve(event.data as ApiReply);
    signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
    worker.postMessage(call, [port2]);
  });
}
