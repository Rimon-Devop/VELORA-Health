import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, expect, inject } from 'vitest';
import { handleApi } from '@/server/api';
import type { Env } from '@/server/env';
import type { Appointment, AppointmentDetail, Availability, Contact, Slot } from '@/lib/api-types';

export const admin = postgres(inject('adminUrl'), { max: 4, onnotice: () => {} });
export const app = postgres(inject('appUrl'), { max: 2, prepare: false, onnotice: () => {} });
afterAll(async () => {
  await Promise.all([admin.end(), app.end()]);
});

export const PASSWORD = 'local-test-password-only';
export const staffIds = {
  admin: randomUUID(),
  reception: randomUUID(),
  viewer: randomUUID(),
  outsider: randomUUID(),
};
export const env: Env = {
  DATABASE_URL: inject('appUrl'),
  RATE_LIMIT_SALT: 'test-salt',
  RATE_LIMIT_SCALE: '1000',
  LOCAL_STAFF_USERS: JSON.stringify(
    Object.entries(staffIds).map(([role, id]) => ({
      id,
      email: `${role}@velora.example`,
      password: PASSWORD,
    })),
  ),
};

const ORIGIN = 'http://localhost';
type Body = Record<string, unknown>;

/** A browser stand-in: keeps cookies and sends the headers a browser would. */
export class Client {
  cookies = new Map<string, string>();
  mode: 'simulation' | 'authorized' = 'simulation';
  constructor(readonly environment: Env = env) {}

  async raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await handleApi(
      new Request(`${ORIGIN}/api${path}`, {
        method,
        headers: {
          ...(method === 'GET' ? {} : { origin: ORIGIN, 'content-type': 'application/json' }),
          cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
          'x-velora-mode': this.mode,
          ...headers,
        },
        ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      }),
      this.environment,
    );
    const cookie = /^([^=]+)=([^;]*)/.exec(response.headers.get('set-cookie') ?? '');
    if (cookie) {
      if (cookie[2]) this.cookies.set(cookie[1]!, cookie[2]);
      else this.cookies.delete(cookie[1]!);
    }
    return response;
  }
  async call<T = Body>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.raw(method, path, body);
    const data = await response.json();
    expect(response.ok, `${method} ${path}: ${JSON.stringify(data)}`).toBe(true);
    return data as T;
  }
  /** Expects a refusal and returns "status CODE". */
  async refused(method: string, path: string, body?: unknown, headers?: Record<string, string>) {
    const response = await this.raw(method, path, body, headers);
    const data = (await response.json()) as { error?: { code: string } };
    return `${response.status} ${data.error?.code}`;
  }

  slots = async (query = 'service=dental-care') =>
    (await this.call<Availability>('GET', `/availability?${query}`)).slots;
  contacts = async () => (await this.call<{ contacts: Contact[] }>('GET', '/contacts')).contacts;
  detail = (reference: string) => this.call<AppointmentDetail>('GET', `/appointments/${reference}`);

  async book(slot?: Slot, contact = 0, service = 'dental-care') {
    const chosen = slot ?? (await this.slots(`service=${service}`))[0]!;
    const { appointment } = await this.call<{ appointment: Appointment }>('POST', '/appointments', {
      slotId: chosen.id,
      serviceId: service,
      contactId: (await this.contacts())[contact]!.id,
      key: randomUUID(),
    });
    return appointment;
  }
}

export async function visitor() {
  const client = new Client();
  await client.call('POST', '/demo/session', {});
  return client;
}

export async function staffMember(role: keyof typeof staffIds) {
  const client = new Client();
  client.mode = 'authorized';
  await client.call('POST', '/staff/login', { email: `${role}@velora.example`, password: PASSWORD });
  return client;
}

/** The workspace behind a client's demo cookie, looked up as administrator. */
export async function workspaceOf(client: Client) {
  const [row] = await admin`
    select workspace_id as id from velora.demo_sessions where token_hash = sha256(${client.cookies.get('velora_demo')!}::text::bytea)`;
  return row!.id as string;
}
export const key = randomUUID;
