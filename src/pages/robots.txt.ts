import type { APIRoute } from 'astro';

/** The clinic is fictional, so crawling stays closed unless the owner opens it at build time. */
export const GET: APIRoute = () =>
  new Response(
    import.meta.env.PUBLIC_ALLOW_INDEXING === 'true'
      ? 'User-agent: *\nDisallow: /api/\nDisallow: /staff\nDisallow: /book\nDisallow: /appointment\n'
      : 'User-agent: *\nDisallow: /\n',
  );
