import type { z } from 'zod';
import { ApiError } from './errors';

const MAX_BODY = 4096;

export const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });

/** Browsers always send Origin on these methods, so a missing header is refused too. */
export function assertSameOrigin(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) throw new ApiError('BAD_ORIGIN');
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError('INVALID_REQUEST');
  return result.data;
}

export async function readBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    throw new ApiError('UNSUPPORTED_MEDIA_TYPE');
  }
  const text = await request.text();
  if (text.length > MAX_BODY) throw new ApiError('PAYLOAD_TOO_LARGE');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ApiError('INVALID_REQUEST');
  }
  return parse(schema, value);
}

/** Empty values in a query string mean "no filter". */
export function readQuery<T extends z.ZodType>(url: URL, schema: T): z.infer<T> {
  return parse(schema, Object.fromEntries([...url.searchParams].filter(([, value]) => value !== '')));
}

// Cookies ----------------------------------------------------------------------

const cookieName = (url: URL, name: string) => (url.protocol === 'https:' ? `__Host-${name}` : name);

export function getCookie(request: Request, name: string) {
  const wanted = cookieName(new URL(request.url), name);
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, value] = part.trim().split('=');
    if (key === wanted && value) return value;
  }
  return null;
}

export function setCookie(request: Request, name: string, value: string, maxAge: number) {
  const url = new URL(request.url);
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${cookieName(url, name)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

// Tokens -------------------------------------------------------------------------

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export async function sha256(text: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}
