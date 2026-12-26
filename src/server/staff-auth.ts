import { z } from 'zod';
import type { Env } from './env';
import { ApiError } from './errors';

const localUsers = z.array(z.object({ id: z.uuid(), email: z.email(), password: z.string().min(16) }));
const isLoopback = (hostname: string) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

/**
 * Checks a password with the identity provider and returns the auth user id.
 * Supabase Auth is used whenever it is configured. LOCAL_STAFF_USERS is a
 * development and test fixture that is ignored unless the site runs on localhost.
 */
export async function verifyPassword(
  env: Env,
  requestUrl: string,
  email: string,
  password: string,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
    let response: Response;
    try {
      response = await fetcher(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: env.SUPABASE_ANON_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new ApiError('SERVICE_UNAVAILABLE');
    }
    if (response.status >= 500 || response.status === 429) throw new ApiError('SERVICE_UNAVAILABLE');
    if (!response.ok) throw new ApiError('INVALID_CREDENTIALS');
    // The Supabase tokens are discarded: VELORA issues its own opaque session.
    const body = z.object({ user: z.object({ id: z.uuid() }) }).safeParse(await response.json());
    if (!body.success) throw new ApiError('SERVICE_UNAVAILABLE');
    return body.data.user.id;
  }
  if (env.LOCAL_STAFF_USERS && isLoopback(new URL(requestUrl).hostname)) {
    const user = localUsers
      .parse(JSON.parse(env.LOCAL_STAFF_USERS))
      .find((u) => u.email === email && u.password === password);
    if (!user) throw new ApiError('INVALID_CREDENTIALS');
    return user.id;
  }
  throw new ApiError('STAFF_AUTH_UNAVAILABLE');
}
