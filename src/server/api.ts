import { z } from 'zod';
import { locations, practitioners, services } from '@/data/catalog';
import { getCookie, setCookie } from './cookies';
import { connect, errorCode, toApiError, transaction, type Sql, type Tx } from './db';
import type { Env } from './env';
import { ApiError } from './errors';
import { assertSameOrigin, json, newToken, parse, readBody, readQuery, sha256 } from './http';
import { processOutbox } from './notifications';
import * as read from './queries';
import { verifyPassword } from './staff-auth';

const DEMO_COOKIE = 'velora_demo';
const STAFF_COOKIE = 'velora_staff';
const DEMO_SECONDS = 24 * 60 * 60;
const STAFF_SECONDS = 8 * 60 * 60;

// Schemas. Strict objects: an unexpected field, such as a name or a phone number, is refused.
const ids = <T extends { id: string }>(items: T[]) =>
  z.enum(items.map((item) => item.id) as [string, ...string[]]);
const service = ids(services);
const location = ids(locations);
const practitioner = ids(practitioners);
const date = z.iso.date();
const page = z.coerce.number().int().min(1).max(500).default(1);
const key = z.uuid();
const version = z.number().int().positive();
const slotFilter = {
  service: service.optional(),
  location: location.optional(),
  practitioner: practitioner.optional(),
};

const bodies = {
  session: z.strictObject({ reset: z.boolean().default(false) }),
  book: z.strictObject({ slotId: z.uuid(), serviceId: service, contactId: z.uuid(), key }),
  cancel: z.strictObject({ version, key }),
  reschedule: z.strictObject({ slotId: z.uuid(), version, key }),
  status: z.strictObject({ to: z.enum(['checked_in', 'completed', 'cancelled', 'no_show']), version, key }),
  waitlist: z.strictObject({
    serviceId: service,
    locationId: location.nullable(),
    practitionerId: practitioner.nullable(),
    contactId: z.uuid(),
  }),
  login: z.strictObject({ email: z.email().max(200), password: z.string().min(1).max(200) }),
  slot: z.strictObject({ blocked: z.boolean() }),
  shift: z.strictObject({
    practitionerId: practitioner,
    locationId: location,
    date,
    start: z.iso.time({ precision: -1 }),
    end: z.iso.time({ precision: -1 }),
  }),
  process: z.strictObject({ earlyReminders: z.boolean().default(false) }),
};
const range = (maxDays: number) =>
  z
    .object({ from: date, to: date, location: location.optional(), practitioner: practitioner.optional() })
    .refine(({ from, to }) => {
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
      return days >= 0 && days < maxDays;
    });

interface Context {
  request: Request;
  url: URL;
  env: Env;
  sql: Sql;
  params: string[];
  /** Runs work after the response where the platform allows it, otherwise before. */
  defer: (work: Promise<unknown>) => Promise<void>;
}
type Handler = (context: Context) => Promise<Response>;
type Limit = 'read' | 'write' | 'session' | 'login';
interface Route {
  method: 'GET' | 'POST' | 'DELETE';
  pattern: RegExp;
  limit: Limit;
  handler: Handler;
}

const UUID = '([0-9a-f-]{36})';
const routes: Route[] = [];
function route(method: Route['method'], path: string, handler: Handler, limit?: Limit) {
  routes.push({
    method,
    pattern: new RegExp(`^/api${path}$`),
    limit: limit ?? (method === 'GET' ? 'read' : 'write'),
    handler,
  });
}

// Opening a context ----------------------------------------------------------------

type Opener = (tx: Tx) => Promise<Record<string, unknown>>;

async function visitor({ request }: Context): Promise<Opener> {
  const token = getCookie(request, DEMO_COOKIE);
  if (!token) throw new ApiError('SESSION_EXPIRED');
  const hash = await sha256(token);
  return async (tx) => {
    const [row] = await tx`select velora.open_demo(decode(${hash}, 'hex'), 'visitor') as session`;
    return row?.session;
  };
}

/**
 * The staff screens serve two separate worlds. The client says which one it is
 * showing, and each needs its own cookie: a demo session can only ever open the
 * simulation of its own workspace, and a staff session only its staff workspace.
 */
async function staff({ request }: Context): Promise<Opener> {
  if (request.headers.get('x-velora-mode') === 'authorized') {
    const token = getCookie(request, STAFF_COOKIE);
    if (!token) throw new ApiError('STAFF_SESSION_EXPIRED');
    const hash = await sha256(token);
    return async (tx) => {
      const [row] = await tx`select velora.open_staff(decode(${hash}, 'hex')) as session`;
      return row?.session;
    };
  }
  const token = getCookie(request, DEMO_COOKIE);
  if (!token) throw new ApiError('SESSION_EXPIRED');
  const hash = await sha256(token);
  return async (tx) => {
    const [row] = await tx`select velora.open_demo(decode(${hash}, 'hex'), 'staff_simulation') as session`;
    return row?.session;
  };
}

/** A route that opens a context and returns whatever one transaction reads or writes. */
const scoped =
  (
    who: (context: Context) => Promise<Opener>,
    work: (tx: Tx, context: Context) => Promise<unknown>,
  ): Handler =>
  async (context) => {
    const open = await who(context);
    return json(
      await transaction(context.sql, async (tx) => {
        await open(tx);
        return work(tx, context);
      }),
    );
  };

/** A booking change. New previews are rendered straight after the commit; the cron job is the fallback. */
const change =
  <T extends z.ZodType>(
    who: (context: Context) => Promise<Opener>,
    schema: T,
    work: (tx: Tx, body: z.infer<T>, hash: string, context: Context) => Promise<unknown>,
    status = 200,
  ): Handler =>
  async (context) => {
    const open = await who(context);
    const body = await readBody(context.request, schema);
    // The key itself is part of the row's identity, not of the payload being compared.
    const hash = await sha256(JSON.stringify([context.params, { ...(body as object), key: undefined }]));
    const result = await transaction(context.sql, async (tx) => {
      await open(tx);
      return work(tx, body, hash, context);
    });
    await context.defer(processOutbox(context.sql, { limit: 5, open }));
    return json(result, status);
  };

const first = (rows: readonly Record<string, unknown>[]) => rows[0]?.result;

// Demo sessions ----------------------------------------------------------------------

route('GET', '/health', async ({ sql }) => {
  await sql`select 1`;
  return json({ ok: true });
});

route('GET', '/demo/session', async (context) => {
  if (!getCookie(context.request, DEMO_COOKIE)) return json({ session: null });
  const open = await visitor(context);
  try {
    return json({ session: await transaction(context.sql, open) });
  } catch (error) {
    if (toApiError(error)?.code === 'SESSION_EXPIRED') return json({ session: null });
    throw error;
  }
});

route(
  'POST',
  '/demo/session',
  async (context) => {
    const { request, sql } = context;
    const { reset } = await readBody(request, bodies.session);
    const current = getCookie(request, DEMO_COOKIE);
    if (current && !reset) {
      try {
        return json({ session: await transaction(sql, await visitor(context)) });
      } catch (error) {
        if (toApiError(error)?.code !== 'SESSION_EXPIRED') throw error;
      }
    }
    const token = newToken();
    const oldHash = current && (await sha256(current));
    const hash = await sha256(token);
    const session = await transaction(sql, async (tx) => {
      if (oldHash) await tx`select velora.delete_demo(decode(${oldHash}, 'hex'))`;
      return first(await tx`select velora.create_demo(decode(${hash}, 'hex')) as result`);
    });
    return json({ session }, 201, { 'set-cookie': setCookie(request, DEMO_COOKIE, token, DEMO_SECONDS) });
  },
  'session',
);

route('DELETE', '/demo/session', async ({ request, sql }) => {
  const token = getCookie(request, DEMO_COOKIE);
  if (token) await sql`select velora.delete_demo(decode(${await sha256(token)}, 'hex'))`;
  return json({ session: null }, 200, { 'set-cookie': setCookie(request, DEMO_COOKIE, '', 0) });
});

// Visitor ----------------------------------------------------------------------------

const availabilityQuery = z.object({ ...slotFilter, date: date.optional() });

route(
  'GET',
  '/contacts',
  scoped(visitor, async (tx) => ({ contacts: await read.contacts(tx) })),
);
route(
  'GET',
  '/availability',
  scoped(visitor, (tx, { url }) => read.availability(tx, readQuery(url, availabilityQuery))),
);
route(
  'GET',
  '/availability/next',
  scoped(visitor, async (tx, { url }) => ({
    slots: await read.nextAvailable(
      tx,
      readQuery(url, z.object({ practitioner: practitioner.optional() })).practitioner,
    ),
  })),
);
route(
  'GET',
  '/appointments',
  scoped(visitor, async (tx) => ({ appointments: await read.visitorAppointments(tx) })),
);
route(
  'GET',
  '/appointments/(VH-[A-Z0-9]{6})',
  scoped(visitor, (tx, { params }) => read.appointmentDetail(tx, { reference: params[0]! })),
);
route(
  'POST',
  '/appointments',
  change(
    visitor,
    bodies.book,
    async (tx, b, hash) =>
      first(
        await tx`select velora.book(${b.slotId}, ${b.serviceId}, ${b.contactId}, ${b.key}, ${hash}) as result`,
      ),
    201,
  ),
);

const reschedule = async (tx: Tx, b: z.infer<typeof bodies.reschedule>, hash: string, { params }: Context) =>
  first(
    await tx`select velora.reschedule(${parse(z.uuid(), params[0])}, ${b.version}, ${b.slotId}, ${b.key}, ${hash}) as result`,
  );
const setStatus = async (tx: Tx, id: string | undefined, v: number, to: string, k: string, hash: string) =>
  first(await tx`select velora.change_status(${parse(z.uuid(), id)}, ${v}, ${to}, ${k}, ${hash}) as result`);

route('POST', `/appointments/${UUID}/reschedule`, change(visitor, bodies.reschedule, reschedule));
route(
  'POST',
  `/appointments/${UUID}/cancel`,
  change(visitor, bodies.cancel, (tx, b, hash, { params }) =>
    setStatus(tx, params[0], b.version, 'cancelled', b.key, hash),
  ),
);

route(
  'GET',
  '/waitlist',
  scoped(visitor, async (tx) => ({ entries: await read.waitlist(tx) })),
);
route(
  'POST',
  '/waitlist',
  change(
    visitor,
    bodies.waitlist,
    async (tx, b) =>
      first(
        await tx`select velora.join_waitlist(${b.serviceId}, ${b.locationId}, ${b.practitionerId}, ${b.contactId}) as result`,
      ),
    201,
  ),
);
route(
  'DELETE',
  `/waitlist/${UUID}`,
  scoped(visitor, async (tx, { params }) =>
    first(await tx`select velora.leave_waitlist(${parse(z.uuid(), params[0])}) as result`),
  ),
);

// Staff ------------------------------------------------------------------------------

route(
  'POST',
  '/staff/login',
  async ({ request, env, sql }) => {
    const { email, password } = await readBody(request, bodies.login);
    const user = await verifyPassword(env, request.url, email, password);
    const token = newToken();
    const hash = await sha256(token);
    const [row] = await sql`
      select velora.start_staff_session(decode(${hash}, 'hex'), ${user}, make_interval(secs => ${STAFF_SECONDS})) as staff`;
    return json({ staff: row?.staff }, 200, {
      'set-cookie': setCookie(request, STAFF_COOKIE, token, STAFF_SECONDS),
    });
  },
  'login',
);
route('POST', '/staff/logout', async ({ request, sql }) => {
  const token = getCookie(request, STAFF_COOKIE);
  if (token) await sql`select velora.end_staff_session(decode(${await sha256(token)}, 'hex'))`;
  return json({ ok: true }, 200, { 'set-cookie': setCookie(request, STAFF_COOKIE, '', 0) });
});

route('GET', '/staff/session', async (context) =>
  json({ session: await transaction(context.sql, await staff(context)) }),
);
route('GET', '/staff/overview', scoped(staff, read.overview));
route(
  'GET',
  '/staff/calendar',
  scoped(staff, (tx, { url }) => read.calendar(tx, readQuery(url, range(7)))),
);
route(
  'GET',
  '/staff/schedule',
  scoped(staff, (tx, { url }) => read.schedule(tx, readQuery(url, range(7)))),
);
route(
  'GET',
  '/staff/report',
  scoped(staff, (tx, { url }) => read.report(tx, readQuery(url, range(31)))),
);
route(
  'GET',
  '/staff/contacts',
  scoped(staff, async (tx) => ({ contacts: await read.contactSummaries(tx) })),
);
route(
  'GET',
  '/staff/availability',
  scoped(staff, (tx, { url }) => read.availability(tx, readQuery(url, availabilityQuery))),
);
route(
  'GET',
  '/staff/activity',
  scoped(staff, (tx, { url }) => read.activity(tx, readQuery(url, z.object({ page })).page)),
);
route(
  'GET',
  '/staff/appointments',
  scoped(staff, (tx, { url }) =>
    read.appointments(
      tx,
      readQuery(
        url,
        z.object({
          ...slotFilter,
          q: z.string().trim().max(40).optional(),
          status: z.enum(['confirmed', 'checked_in', 'completed', 'cancelled', 'no_show']).optional(),
          contact: z.uuid().optional(),
          from: date.optional(),
          to: date.optional(),
          sort: z.enum(['asc', 'desc']).default('asc'),
          page,
        }),
      ),
    ),
  ),
);
route(
  'GET',
  `/staff/appointments/${UUID}`,
  scoped(staff, (tx, { params }) => read.appointmentDetail(tx, { id: parse(z.uuid(), params[0]) })),
);
route(
  'POST',
  `/staff/appointments/${UUID}/status`,
  change(staff, bodies.status, (tx, b, hash, { params }) =>
    setStatus(tx, params[0], b.version, b.to, b.key, hash),
  ),
);
route('POST', `/staff/appointments/${UUID}/reschedule`, change(staff, bodies.reschedule, reschedule));
route(
  'POST',
  `/staff/slots/${UUID}`,
  change(staff, bodies.slot, async (tx, b, _hash, { params }) =>
    first(await tx`select velora.set_slot_blocked(${parse(z.uuid(), params[0])}, ${b.blocked}) as result`),
  ),
);
route(
  'POST',
  '/staff/shifts',
  change(
    staff,
    bodies.shift,
    async (tx, b) =>
      first(
        await tx`select velora.add_shift(${b.practitionerId}, ${b.locationId}, ${b.date}::date, ${b.start}::time, ${b.end}::time) as result`,
      ),
    201,
  ),
);
route(
  'DELETE',
  `/staff/shifts/${UUID}`,
  scoped(staff, async (tx, { params }) =>
    first(await tx`select velora.withdraw_shift(${parse(z.uuid(), params[0])}) as result`),
  ),
);
route(
  'GET',
  '/staff/notifications',
  scoped(staff, (tx, { url }) => {
    const query = readQuery(
      url,
      z.object({
        state: z.enum(['queued', 'previewed', 'retry_scheduled', 'failed', 'cancelled']).optional(),
        page,
      }),
    );
    return read.notifications(tx, query.state, query.page);
  }),
);
route('POST', '/staff/notifications/process', async (context) => {
  const open = await staff(context);
  const { earlyReminders } = await readBody(context.request, bodies.process);
  const asStaff = async (tx: Tx) => {
    await open(tx);
    // Reading the role from the open context keeps viewers out of the visitor path.
    const [row] = await tx`select velora.actor_role() as role`;
    if (row?.role === 'viewer') throw new ApiError('FORBIDDEN');
  };
  return json(await processOutbox(context.sql, { limit: 50, earlyReminders, open: asStaff }));
});
route(
  'POST',
  `/staff/notifications/${UUID}/retry`,
  change(staff, z.strictObject({}), async (tx, _body, _hash, { params }) =>
    first(await tx`select velora.retry_notification(${parse(z.uuid(), params[0])}) as result`),
  ),
);

// Entry point --------------------------------------------------------------------------

const LIMITS: Record<Limit, [hits: number, window: string]> = {
  read: [300, '1 minute'],
  write: [60, '1 minute'],
  session: [12, '1 hour'],
  login: [8, '15 minutes'],
};

async function enforceLimit(request: Request, env: Env, sql: Sql, limit: Limit) {
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const bucket = `${limit}:${await sha256(`${env.RATE_LIMIT_SALT}|${address}`)}`;
  const [hits, window] = LIMITS[limit];
  const allowed = hits * (Number(env.RATE_LIMIT_SCALE) || 1);
  const [row] =
    await sql`select velora.hit_rate_limit(${bucket}, ${allowed}, ${window}::interval) as ok`.catch(
      (error: unknown) => {
        // The first statement opens the connection. In Workers a refused socket has no error code.
        throw errorCode(error) ? error : new ApiError('SERVICE_UNAVAILABLE');
      },
    );
  if (!row?.ok) throw new ApiError('RATE_LIMITED');
}

export async function handleApi(
  request: Request,
  env: Env,
  waitUntil?: (work: Promise<unknown>) => void,
): Promise<Response> {
  const url = new URL(request.url);
  const requestId = crypto.randomUUID();
  let sql: Sql | undefined;
  const background: Promise<unknown>[] = [];
  try {
    const matches = routes.flatMap((r) => {
      const match = r.pattern.exec(url.pathname);
      return match ? [{ ...r, params: match.slice(1) }] : [];
    });
    if (matches.length === 0) throw new ApiError('NOT_FOUND');
    const matched = matches.find((r) => r.method === request.method);
    if (!matched) throw new ApiError('METHOD_NOT_ALLOWED');
    if (request.method !== 'GET') assertSameOrigin(request);
    if (!env.DATABASE_URL || !env.RATE_LIMIT_SALT) throw new ApiError('SERVICE_UNAVAILABLE');

    sql = connect(env.DATABASE_URL);
    await enforceLimit(request, env, sql, matched.limit);
    return await matched.handler({
      request,
      url,
      env,
      sql,
      params: matched.params,
      defer: async (work) => {
        const safe = work.catch((error: unknown) => logError(requestId, url.pathname, error));
        background.push(safe);
        if (!waitUntil) await safe;
      },
    });
  } catch (error) {
    const known = toApiError(error);
    if (!known || known.status >= 500) logError(requestId, url.pathname, error);
    const { code, message, status } = known ?? new ApiError('INTERNAL');
    return json(
      { error: { code, message, requestId } },
      status,
      status === 429 ? { 'retry-after': '60' } : {},
    );
  } finally {
    const client = sql;
    if (client) {
      const close = Promise.allSettled(background).then(() => client.end({ timeout: 2 }));
      if (waitUntil) waitUntil(close);
      else await close;
    }
  }
}

/** Logs the route shape and error class. Never cookies, bodies, references or query values. */
function logError(requestId: string, path: string, error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : undefined;
  console.error(
    JSON.stringify({
      requestId,
      route: path.replace(/[0-9a-f-]{36}/g, ':id').replace(/VH-\w+/g, ':reference'),
      error: error instanceof Error ? error.name : 'unknown',
      code,
    }),
  );
}
