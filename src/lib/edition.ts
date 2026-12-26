/** True when the site is built for a static host and the database runs in the visitor's browser. */
export const BROWSER_EDITION = import.meta.env.PUBLIC_BROWSER_DATABASE === 'true';
