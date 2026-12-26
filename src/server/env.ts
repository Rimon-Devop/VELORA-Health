export interface Env {
  DATABASE_URL?: string;
  /** Keyed into the hash of visitor addresses, so stored rate-limit buckets cannot be reversed. */
  RATE_LIMIT_SALT?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  /** Local development and tests only. See staff-auth.ts. */
  LOCAL_STAFF_USERS?: string;
  /** Multiplies every rate limit. Automated tests share one address and raise it. */
  RATE_LIMIT_SCALE?: string;
}
