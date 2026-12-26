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

type Query = Record<string, string | number | undefined | null>;
export const withQuery = (path: string, query: Query) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value));
  const text = params.toString();
  return text ? `${path}?${text}` : path;
};

export async function api<T>(
  path: string,
  {
    method = 'GET',
    body,
    signal,
  }: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const timeout = AbortSignal.timeout(15_000);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'x-velora-mode': staffMode(),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiFailure(
      'NETWORK',
      'The demo service could not be reached. Check your connection and try again.',
      0,
    );
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const problem = (data as ApiErrorBody | null)?.error;
    throw new ApiFailure(
      problem?.code ?? 'UNAVAILABLE',
      problem?.message ?? 'The demo booking service is temporarily unavailable.',
      response.status,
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
