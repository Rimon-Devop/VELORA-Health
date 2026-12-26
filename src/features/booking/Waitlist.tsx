import { link } from '@/lib/url';
import { useState } from 'react';
import { practitionerById, serviceById } from '@/data/catalog';
import { useLoad } from '@/features/shared/hooks';
import { Problem } from '@/features/shared/ui';
import { api, ensureDemo, messageOf } from '@/lib/api';
import type { Contact, WaitlistEntry } from '@/lib/api-types';
import { clinicDate, formatShortDay, formatTime } from '@/lib/time';

export function JoinWaitlist(props: {
  service: string;
  location: string | null;
  practitioner: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className="waitlist" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>No time that suits you?</summary>
      {open && <JoinForm {...props} />}
    </details>
  );
}

function JoinForm({
  service,
  location,
  practitioner,
}: {
  service: string;
  location: string | null;
  practitioner: string | null;
}) {
  const [contactId, setContactId] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const contacts = useLoad('contacts', async (signal) => {
    await ensureDemo();
    return (await api<{ contacts: Contact[] }>('/contacts', { signal })).contacts;
  });
  const chosen = contactId || contacts.data?.[0]?.id;

  async function join() {
    if (!chosen) return;
    setState('busy');
    setError(null);
    try {
      await api('/waitlist', {
        method: 'POST',
        body: { serviceId: service, locationId: location, practitionerId: practitioner, contactId: chosen },
      });
      setState('done');
    } catch (failure) {
      setError(messageOf(failure));
      setState('idle');
    }
  }
  if (state === 'done') {
    return (
      <p role="status">
        Added to the demo waiting list. When a matching time is cancelled in this workspace, it appears under{' '}
        <a href={link('/appointment/manage')}>your demo appointments</a>.
      </p>
    );
  }
  return (
    <>
      <p>
        Join the demo waiting list for {serviceById(service).title}
        {practitioner && ` with ${practitionerById(practitioner).name}`}. If a matching time is cancelled, it
        is offered to you. It is not held.
      </p>
      <div className="inline-form">
        <div>
          <label htmlFor="waitlist-contact">Demo profile</label>
          <select
            id="waitlist-contact"
            value={chosen ?? ''}
            onChange={(event) => setContactId(event.target.value)}
          >
            {contacts.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.alias}
              </option>
            ))}
          </select>
        </div>
        <button
          className="btn btn--outline"
          type="button"
          disabled={!chosen || state === 'busy'}
          onClick={join}
        >
          Join the waiting list
        </button>
      </div>
      {(error || contacts.error) && <Problem>{error ?? messageOf(contacts.error)}</Problem>}
    </>
  );
}

export function WaitlistEntries({ entries, onChanged }: { entries: WaitlistEntry[]; onChanged: () => void }) {
  const [error, setError] = useState<string | null>(null);
  if (entries.length === 0) return null;
  async function leave(id: string) {
    try {
      await api(`/waitlist/${id}`, { method: 'DELETE' });
      onChanged();
    } catch (failure) {
      setError(messageOf(failure));
    }
  }
  return (
    <section className="waitlist-entries" aria-labelledby="waitlist-title">
      <h2 id="waitlist-title">Waiting list</h2>
      {error && <Problem>{error}</Problem>}
      <ul>
        {entries.map((entry) => (
          <li key={entry.id}>
            <div>
              <strong>{serviceById(entry.serviceId).title}</strong>
              <p>
                {entry.contact}.{' '}
                {entry.offeredSlot
                  ? `${formatShortDay(entry.offeredSlot.startAt)} at ${formatTime(entry.offeredSlot.startAt)} with ${practitionerById(entry.offeredSlot.practitionerId).name} is free now.`
                  : 'Waiting for a matching time.'}
              </p>
            </div>
            {entry.offeredSlot && (
              <a
                className="btn btn--small"
                href={link('/book', {
                  service: entry.serviceId,
                  practitioner: entry.offeredSlot.practitionerId,
                  date: clinicDate(entry.offeredSlot.startAt),
                  slot: entry.offeredSlot.id,
                })}
              >
                Book this time
              </a>
            )}
            <button className="btn btn--outline btn--small" type="button" onClick={() => leave(entry.id)}>
              Leave the list
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
