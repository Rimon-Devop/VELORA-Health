/**
 * Replaces src/server/cookies.ts in the browser edition. A service worker cannot
 * read or set cookies, so the session token is kept beside the database instead.
 */
const jar = new Map<string, string>();

export const loadCookies = (saved: Record<string, string>) => {
  for (const [name, value] of Object.entries(saved)) jar.set(name, value);
};
export const savedCookies = () => Object.fromEntries(jar);

export const getCookie = (_request: Request, name: string) => jar.get(name) ?? null;
export function setCookie(_request: Request, name: string, value: string, maxAge: number) {
  if (maxAge > 0) jar.set(name, value);
  else jar.delete(name);
  return '';
}
