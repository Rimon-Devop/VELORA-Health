import { transaction, type Sql, type Tx } from './db';

interface Claimed {
  workspaceId: string;
  id: string;
  kind: 'confirmation' | 'reminder' | 'rescheduled' | 'cancellation' | 'waitlist_offer';
  attempt: number;
  fail: boolean;
  reference: string | null;
  when: string;
  service: string;
  practitioner: string;
  location: string;
}

/** Builds the text of a preview. Nothing in this project delivers it anywhere. */
export function renderPreview(item: Claimed) {
  const visit = `${item.service} with ${item.practitioner}\n${item.when} (Europe/Amsterdam)\nVELORA ${item.location}`;
  const footer = 'Preview only. No message was sent. VELORA Health is a fictional clinic.';
  const templates = {
    confirmation: [
      `Your demo appointment is confirmed: ${item.reference}`,
      `Your fictional appointment is confirmed.\n\n${visit}\nBooking reference: ${item.reference}`,
    ],
    reminder: [
      `Reminder for your demo appointment: ${item.reference}`,
      `This is a reminder of your fictional appointment.\n\n${visit}\nBooking reference: ${item.reference}`,
    ],
    rescheduled: [
      `Your demo appointment has moved: ${item.reference}`,
      `Your fictional appointment has a new time.\n\n${visit}\nBooking reference: ${item.reference}`,
    ],
    cancellation: [
      `Your demo appointment is cancelled: ${item.reference}`,
      `Your fictional appointment was cancelled.\n\n${visit}\nBooking reference: ${item.reference}`,
    ],
    waitlist_offer: [
      'A demo time has opened up',
      `A time matching your waiting-list request is free. It is not held for you.\n\n${visit}`,
    ],
  } as const;
  const [subject, body] = templates[item.kind];
  return { subject, body: `${body}\n\n${footer}` };
}

/**
 * Claims due previews, renders them and records each outcome. Claiming and
 * finishing are separate transactions: if the Worker stops in between, the
 * two-minute lease runs out and the item is picked up again.
 */
export async function processOutbox(
  sql: Sql,
  {
    limit = 20,
    earlyReminders = false,
    open = async () => {},
  }: {
    limit?: number;
    earlyReminders?: boolean;
    /** Opens the request context. Left out by the scheduled job, which serves every workspace. */
    open?: (tx: Tx) => Promise<unknown>;
  } = {},
) {
  const claimed = await transaction(sql, async (tx) => {
    await open(tx);
    const [row] = await tx`select velora.claim_notifications(${limit}, ${earlyReminders}) as items`;
    return row?.items as Claimed[];
  });
  if (claimed.length === 0) return { processed: 0, failed: 0 };

  const results = claimed.map((item) => {
    const key = { workspaceId: item.workspaceId, id: item.id, attempt: item.attempt };
    if (item.fail)
      return { ...key, ok: false, subject: null, body: null, error: 'Simulated preview failure' };
    try {
      return { ...key, ok: true, ...renderPreview(item), error: null };
    } catch {
      return { ...key, ok: false, subject: null, body: null, error: 'The preview could not be rendered' };
    }
  });
  await transaction(sql, async (tx) => {
    await open(tx);
    await tx`select velora.finish_notifications(${tx.json(results)})`;
  });
  return { processed: results.length, failed: results.filter((r) => !r.ok).length };
}

/** Runs every five minutes: due previews, expired demo workspaces, staff schedules. */
export async function runScheduled(sql: Sql) {
  let processed = 0;
  for (let batch = 0; batch < 10; batch++) {
    const result = await processOutbox(sql, { limit: 50 });
    processed += result.processed;
    if (result.processed < 50) break;
  }
  const [row] = await sql`select velora.clean_up(100) as removed`;
  await sql`select velora.extend_staff_schedules()`;
  return { processed, removed: Number(row?.removed ?? 0) };
}
