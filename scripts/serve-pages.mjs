/**
 * Serves dist-pages the way GitHub Pages does, for local checks of the browser edition.
 * Addresses without the base path are redirected to it, which GitHub Pages does not do.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const base = process.env.BASE_PATH ?? '/VELORA-Health';
const port = Number(process.env.PORT ?? 4398);
const root = path.resolve('dist-pages');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.gz': 'application/gzip',
};

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  if (url.pathname !== base && !url.pathname.startsWith(`${base}/`)) {
    return response.writeHead(302, { location: `${base}${url.pathname}${url.search}` }).end();
  }
  const name = path.join(root, decodeURIComponent(url.pathname.slice(base.length)));
  const found = [name, `${name}.html`, path.join(name, 'index.html')].find(
    (file) => file.startsWith(root) && existsSync(file) && statSync(file).isFile(),
  );
  const file = found ?? path.join(root, '404.html');
  response.writeHead(found ? 200 : 404, {
    'content-type': types[path.extname(file)] ?? 'application/octet-stream',
  });
  response.end(readFileSync(file));
}).listen(port, () => console.log(`http://localhost:${port}${base}/`));
