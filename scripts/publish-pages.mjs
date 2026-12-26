/**
 * Copies the browser edition from dist-pages to the root folder of the repository,
 * where GitHub Pages serves it ("Deploy from a branch", main, / (root)).
 * .pages-files lists what the last run wrote, so that outdated files are removed.
 */
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const LIST = '.pages-files';
const previous = existsSync(LIST) ? readFileSync(LIST, 'utf8').split('\n').filter(Boolean) : [];
const next = readdirSync('dist-pages', { recursive: true })
  .map(String)
  .filter((name) => statSync(path.join('dist-pages', name)).isFile())
  .sort();

const known = new Set(previous);
const occupied = next.filter((name) => existsSync(name) && !known.has(name));
if (occupied.length > 0) throw new Error(`Not written by this script: ${occupied.join(', ')}`);

const wanted = new Set(next);
for (const name of previous) if (!wanted.has(name)) rmSync(name, { force: true });
for (const name of next) cpSync(path.join('dist-pages', name), name);
writeFileSync(LIST, `${next.join('\n')}\n`);
console.log(`Published ${next.length} files to the root folder`);
