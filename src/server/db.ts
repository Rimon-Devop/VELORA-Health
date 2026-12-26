import postgres from 'postgres';
import { ApiError, isErrorCode } from './errors';

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

/** One short-lived connection per request. Works with Supabase's transaction pooler. */
export function connect(url: string): Sql {
  return postgres(url, {
    max: 1,
    prepare: false,
    fetch_types: false,
    connect_timeout: 8,
    idle_timeout: 5,
    onnotice: () => {},
    connection: { application_name: 'velora-worker', statement_timeout: 10_000 },
  });
}

const RETRYABLE = new Set(['40001', '40P01']);
const UNAVAILABLE = /^(CONNECT|CONNECTION_|ECONN|ENOTFOUND|EHOST|ETIMEDOUT|57P|53|08|28)/;

/** Runs a transaction, repeating it once after a deadlock or serialization failure. */
export async function transaction<T>(sql: Sql, work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return (await sql.begin(work)) as T;
    } catch (error) {
      if (attempt === 1 && RETRYABLE.has(errorCode(error))) continue;
      throw error;
    }
  }
}

export const errorCode = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';

/** Turns database failures into public errors. VH001 is raised by velora.raise(). */
export function toApiError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error;
  const code = errorCode(error);
  if (code === 'VH001' && error instanceof Error && isErrorCode(error.message)) {
    return new ApiError(error.message);
  }
  if (RETRYABLE.has(code) || UNAVAILABLE.test(code)) return new ApiError('SERVICE_UNAVAILABLE');
  return null;
}
