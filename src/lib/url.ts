import { withQuery, type Query } from './query';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Address of a page or file of this site, also when the site lives below a path such as /VELORA-Health. */
export const link = (path: string, query: Query = {}) => BASE + withQuery(path, query);

/** Path of the current page without the base and without a file ending. */
export const pagePath = (pathname: string) =>
  (BASE && pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname)
    .replace(/(\/index)?\.html$/, '')
    .replace(/(.)\/$/, '$1') || '/';
