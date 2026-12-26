import { link } from '@/lib/url';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { locationById, practitionerById, serviceById } from '@/data/catalog';
import { SlotPicker } from '@/features/shared/SlotPicker';
import { useLoad, useRequestKey, useUrl } from '@/features/shared/hooks';
import { Dialog, PreviewList, Problem, StatusBadge, Timeline } from '@/features/shared/ui';
import { api, codeOf, currentDemo, messageOf } from '@/lib/api';
import type { Appointment, AppointmentDetail, Slot, WaitlistEntry } from '@/lib/api-types';
import { formatFull, formatShortDay, formatTime } from '@/lib/time';
import { WaitlistEntries } from './Waitlist';

export default function ManageApp() {
  const { ready, hash } = useUrl();
  if (!ready) return <p className="loading">Loading your demo appointments…</p>;
  return /^VH-[A-Z0-9]{6}$/.test(hash) ? <Detail key={hash} reference={hash} /> : <List />;
}

function NoWorkspace({ expired }: { expired: boolean }) {
  return (
    <div className="panel-narrow">
      <h2>{expired ? 'Your demo session has expired.' : 'No demo appointments yet.'}</h2>
      <p>
        {expired
          ? 'Demo workspaces are removed after 24 hours, or when you reset them. Start a new booking to continue.'
          : 'Bookings you make appear here for 24 hours, in this browser only.'}
      </p>
      <a className="btn" href={link('/book')}>
        Book a demo appointment <Icon name="arrow-out" />
      </a>
    </div>
  );
}

function List() {
  const { data, error, loading, reload } = useLoad('list', async (signal) => {
    if (!(await currentDemo())) return null;
    const [{ appointments }, { entries }] = await Promise.all([
      api<{ appointments: Appointment[] }>('/appointments', { signal }),
      api<{ entries: WaitlistEntry[] }>('/waitlist', { signal }),
    ]);
    return { appointments, entries };
  });
  if (error) return <Problem onRetry={reload}>{messageOf(error)}</Problem>;
  if (!data) {
    return loading ? (
      <p className="loading">Loading your demo appointments…</p>
    ) : (
      <NoWorkspace expired={false} />
    );
  }
  return (
    <>
      {data.appointments.length === 0 ? (
        <NoWorkspace expired={false} />
      ) : (
        <ul className="appointment-list">
          {data.appointments.map((a) => (
            <li key={a.id}>
              <a href={`#${a.reference}`}>
                <span>
                  <strong>{serviceById(a.serviceId).title}</strong>
                  <span>
                    {practitionerById(a.practitionerId).name}, {locationById(a.locationId).name}
                  </span>
                </span>
                <span>
                  <strong>
                    {formatShortDay(a.startAt)}, {formatTime(a.startAt)}
                  </strong>
                  <span>{a.reference}</span>
                </span>
                <StatusBadge status={a.status} />
                <Icon name="arrow-right" />
              </a>
            </li>
          ))}
        </ul>
      )}
      <WaitlistEntries entries={data.entries} onChanged={reload} />
    </>
  );
}

function Detail({ reference }: { reference: string }) {
  const { data, error, loading, reload } = useLoad(reference, (signal) =>
    api<AppointmentDetail>(`/appointments/${reference}`, { signal }),
  );
  const [mode, setMode] = useState<'view' | 'reschedule' | 'cancel'>('view');
  const [slot, setSlot] = useState<Slot | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pickerRound, setPickerRound] = useState(0);
  const busy = sending || loading;
  const requestKey = useRequestKey();
  const pickerHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (mode === 'reschedule') pickerHeading.current?.focus();
  }, [mode]);

  const back = (
    <a className="text-link" href={link('/appointment/manage')}>
      <Icon name="arrow-left" /> All demo appointments
    </a>
  );
  if (error && !data) {
    return codeOf(error) === 'SESSION_EXPIRED' ? (
      <NoWorkspace expired />
    ) : (
      <>
        {back}
        <Problem onRetry={reload}>{messageOf(error)}</Problem>
      </>
    );
  }
  if (!data) return <p className="loading">Loading your demo appointment…</p>;
  const { appointment: a, events, notifications } = data;
  // eslint-disable-next-line react-hooks/purity -- compares with the current time on purpose; the server decides
  const changeable = a.status === 'confirmed' && new Date(a.startAt).getTime() > Date.now();

  async function submit(action: 'cancel' | 'reschedule', extra: object, success: string) {
    setSending(true);
    setProblem(null);
    setDone(null);
    const payload = { action, id: a.id, version: a.version, ...extra };
    try {
      await api(`/appointments/${a.id}/${action}`, {
        method: 'POST',
        body: { version: a.version, ...extra, key: requestKey(payload) },
      });
      setMode('view');
      setSlot(null);
      setDone(success);
    } catch (failure) {
      const taken = codeOf(failure) === 'SLOT_UNAVAILABLE';
      setProblem(
        taken
          ? 'The new time is no longer available. Your original demo appointment is unchanged.'
          : messageOf(failure),
      );
      if (taken) {
        setSlot(null);
        setPickerRound((n) => n + 1);
      }
      if (action === 'cancel') setMode('view');
    } finally {
      setSending(false);
      reload();
    }
  }

  return (
    <>
      {back}
      <div className="manage">
        <section>
          <div className="manage-title">
            <h2>{serviceById(a.serviceId).title}</h2>
            <StatusBadge status={a.status} />
          </div>
          <div aria-live="polite">{done && <p className="notice">{done}</p>}</div>
          {problem && <Problem>{problem}</Problem>}
          <dl className="facts">
            <div>
              <dt>Booking reference</dt>
              <dd>{a.reference}</dd>
            </div>
            <div>
              <dt>When</dt>
              <dd>
                {formatFull(a.startAt)}, {formatTime(a.startAt)} (Europe/Amsterdam)
              </dd>
            </div>
            <div>
              <dt>Practitioner</dt>
              <dd>{practitionerById(a.practitionerId).name}</dd>
            </div>
            <div>
              <dt>Clinic</dt>
              <dd>{locationById(a.locationId).name}</dd>
            </div>
            <div>
              <dt>Demo profile</dt>
              <dd>{a.contact}</dd>
            </div>
          </dl>
          {mode !== 'reschedule' &&
            (changeable ? (
              <div className="booking-actions">
                <button className="btn" type="button" onClick={() => setMode('reschedule')}>
                  Choose a new time
                </button>
                <button className="btn btn--danger" type="button" onClick={() => setMode('cancel')}>
                  Cancel demo appointment
                </button>
              </div>
            ) : (
              <p className="hint">This appointment can no longer be changed here.</p>
            ))}

          {mode === 'reschedule' && (
            <div className="reschedule">
              <h3 ref={pickerHeading} tabIndex={-1}>
                Choose a new time
              </h3>
              <p>Your current time stays booked until the new one is confirmed.</p>
              <SlotPicker
                key={pickerRound}
                source="/availability"
                filter={{ service: a.serviceId }}
                date={date}
                onDate={(value) => {
                  setDate(value);
                  setSlot(null);
                }}
                selected={slot?.id ?? null}
                onSelect={setSlot}
              />
              <div className="booking-actions">
                <button className="btn btn--outline" type="button" onClick={() => setMode('view')}>
                  Keep the current time
                </button>
                <button
                  className="btn"
                  type="button"
                  disabled={!slot || busy}
                  onClick={() =>
                    slot && submit('reschedule', { slotId: slot.id }, 'Your demo appointment has a new time.')
                  }
                >
                  {slot
                    ? `Move to ${formatShortDay(slot.startAt)}, ${formatTime(slot.startAt)}`
                    : 'Select a time first'}
                </button>
              </div>
            </div>
          )}
        </section>

        <aside>
          <h3>History</h3>
          <Timeline events={events} />
          <h3>Messages</h3>
          <p>Previews only. No real message is sent.</p>
          <PreviewList items={notifications} />
        </aside>
      </div>

      {mode === 'cancel' && (
        <Dialog title="Cancel this demo appointment?" onClose={() => setMode('view')}>
          <p>
            {formatFull(a.startAt)} at {formatTime(a.startAt)} becomes available again. This cannot be undone,
            but you can book a new appointment.
          </p>
          <div className="booking-actions">
            <button className="btn btn--outline" type="button" onClick={() => setMode('view')}>
              Keep it
            </button>
            <button
              className="btn btn--danger"
              type="button"
              disabled={busy}
              onClick={() => submit('cancel', {}, 'Demo appointment cancelled.')}
            >
              Cancel demo appointment
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
