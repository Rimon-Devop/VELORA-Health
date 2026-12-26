import { askBrowserDatabase } from '@/browser/client';
import { BROWSER_EDITION } from './edition';
import type { ApiErrorBody, DemoSession } from './api-types';

export class ApiFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Which staff world the page shows. Set after a genuine sign-in, cleared on sign-out. */
const MODE_KEY = 'velora-staff-mode';
export const staffMode = () =>
  typeof localStorage !== 'undefined' && localStorage.getItem(MODE_KEY) === 'authorized'
    ? 'authorized'
    : 'simulation';
export function setStaffMode(mode: 'authorized' | 'simulation') {
  if (mode === 'authorized') localStorage.setItem(MODE_KEY, mode);
  else localStorage.removeItem(MODE_KEY);
}

export { withQuery } from './query';

export async function api<T>(
  path: string,
  {
    method = 'GET',
    body,
    signal,
  }: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  // The browser edition downloads its database once, which takes longer on a slow connection.
  const timeout = AbortSignal.timeout(BROWSER_EDITION ? 120_000 : 15_000);
  const ending = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let status: number;
  let data: unknown;
  try {
    if (BROWSER_EDITION) {
      const call = {
        method,
        path,
        mode: staffMode(),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      };
      ({ status, data } = await askBrowserDatabase(call, ending));
    } else {
      const response = await fetch(`/api${path}`, {
        method,
        credentials: 'same-origin',
        headers: {
          'x-velora-mode': staffMode(),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        signal: ending,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      status = response.status;
      data = await response.json().catch(() => null);
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiFailure(
      'NETWORK',
      BROWSER_EDITION
        ? 'The demo database could not start in this browser. Private windows can block it. Check your connection and try again.'
        : 'The demo service could not be reached. Check your connection and try again.',
      0,
    );
  }
  if (status < 200 || status > 299) {
    const problem = (data as ApiErrorBody | null)?.error;
    throw new ApiFailure(
      problem?.code ?? 'UNAVAILABLE',
      problem?.message ?? 'The demo booking service is temporarily unavailable.',
      status,
    );
  }
  return data as T;
}

export const currentDemo = async () => (await api<{ session: DemoSession | null }>('/demo/session')).session;

/** Returns the visitor's demo workspace, creating one only if there is none. */
export async function ensureDemo(): Promise<DemoSession> {
  return (await currentDemo()) ?? startDemo(false);
}
export const startDemo = async (reset: boolean) =>
  (await api<{ session: DemoSession }>('/demo/session', { method: 'POST', body: { reset } })).session;

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.';
export const codeOf = (error: unknown) => (error instanceof ApiFailure ? error.code : 'UNKNOWN');
