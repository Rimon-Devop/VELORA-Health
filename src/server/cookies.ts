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
