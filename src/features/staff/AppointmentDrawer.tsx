import { useState } from 'react';
import { locationById, practitionerById, serviceById } from '@/data/catalog';
import { SlotPicker } from '@/features/shared/SlotPicker';
import { useLoad, useRequestKey } from '@/features/shared/hooks';
import { Dialog, PreviewList, Problem, StatusBadge, Timeline } from '@/features/shared/ui';
import { api, codeOf, messageOf } from '@/lib/api';
import type { AppointmentDetail, AppointmentStatus, Slot } from '@/lib/api-types';
import { statusLabel } from '@/lib/labels';
import { formatFull, formatShortDay, formatTime } from '@/lib/time';
import { useCan, useSession } from './Frame';

type Next = 'checked_in' | 'completed' | 'no_show' | 'cancelled';
const ACTIONS: Record<Next, { label: string; danger?: boolean }> = {
  checked_in: { label: 'Check in' },
  completed: { label: 'Mark completed' },
  no_show: { label: 'Mark no-show', danger: true },
  cancelled: { label: 'Cancel appointment', danger: true },
};

export function AppointmentDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { mode: world } = useSession();
  const can = useCan();
  const { data, error, loading, reload } = useLoad(id, (signal) =>
    api<AppointmentDetail>(`/staff/appointments/${id}`, { signal }),
  );
  const [mode, setMode] = useState<'view' | 'reschedule' | 'cancel'>('view');
  const [slot, setSlot] = useState<Slot | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const busy = sending || loading;
  const requestKey = useRequestKey();
  const a = data?.appointment;

  async function send(path: string, extra: object, message: string) {
    if (!a) return;
    setSending(true);
    setProblem(null);
    setDone(null);
    const body = { ...extra, version: a.version };
    try {
      await api(`/staff/appointments/${a.id}/${path}`, {
        method: 'POST',
        body: { ...body, key: requestKey([path, a.id, body]) },
      });
      setDone(message);
      setMode('view');
      setSlot(null);
      onChanged();
    } catch (failure) {
      const taken = codeOf(failure) === 'SLOT_UNAVAILABLE';
      setProblem(
        taken
          ? 'The new time is no longer available. The original appointment is unchanged.'
          : messageOf(failure),
      );
      if (taken) {
        setSlot(null);
        setRound((n) => n + 1);
      } else setMode('view');
    } finally {
      setSending(false);
      reload();
    }
  }
  const change = (to: Next) =>
    send('status', { to }, `Status changed to ${statusLabel[to as AppointmentStatus].toLowerCase()}.`);

  // eslint-disable-next-line react-hooks/purity -- only decides which buttons to offer; the server decides what is allowed
  const started = a ? new Date(a.startAt).getTime() <= Date.now() : false;
  const next: Next[] =
    a?.status === 'confirmed'
      ? ['checked_in', ...(started ? (['no_show'] as const) : [])]
      : a?.status === 'checked_in'
        ? ['completed']
        : [];

  return (
    <Dialog title={a ? `Appointment ${a.reference}` : 'Appointment'} onClose={onClose} drawer>
      {error ? (
        <Problem onRetry={reload}>{messageOf(error)}</Problem>
      ) : !a || !data ? (
        <p className="loading">Loading the appointment…</p>
      ) : (
        <div className="drawer">
          <StatusBadge status={a.status} />
          <div aria-live="polite">{done && <p className="notice">{done}</p>}</div>
          {problem && <Problem>{problem}</Problem>}
          <dl className="facts">
            <div>
              <dt>When</dt>
              <dd>
                {formatFull(a.startAt)}, {formatTime(a.startAt)} to {formatTime(a.endAt)}
              </dd>
            </div>
            <div>
              <dt>Service</dt>
              <dd>{serviceById(a.serviceId).title}</dd>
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
              <dt>Demo contact</dt>
              <dd>{a.contact}</dd>
            </div>
          </dl>

          {mode === 'view' && can.operate && next.length > 0 && (
            <>
              <div className="booking-actions">
                {next.map((to) => (
                  <button
                    key={to}
                    className={ACTIONS[to].danger ? 'btn btn--danger btn--small' : 'btn btn--small'}
                    type="button"
                    disabled={busy}
                    onClick={() => change(to)}
                  >
                    {ACTIONS[to].label}
                  </button>
                ))}
                {a.status === 'confirmed' && !started && (
                  <button
                    className="btn btn--outline btn--small"
                    type="button"
                    onClick={() => setMode('reschedule')}
                  >
                    Reschedule
                  </button>
                )}
                {a.status === 'confirmed' && (
                  <button
                    className="btn btn--danger btn--small"
                    type="button"
                    onClick={() => setMode('cancel')}
                  >
                    {ACTIONS.cancelled.label}
                  </button>
                )}
              </div>
              {world === 'simulation' && a.status === 'confirmed' && !started && (
                <p className="hint">
                  The simulation allows early check-in so you can follow a future booking. No-show opens after
                  the start time.
                </p>
              )}
            </>
          )}
          {!can.operate && <p className="hint">Your role can read appointments but not change them.</p>}

          {mode === 'cancel' && (
            <div className="notice notice--warning" role="group" aria-label="Confirm cancellation">
              <p>Cancel this appointment? The time becomes available again. This cannot be undone.</p>
              <div className="booking-actions">
                <button
                  className="btn btn--danger btn--small"
                  type="button"
                  disabled={busy}
                  onClick={() => change('cancelled')}
                >
                  Yes, cancel it
                </button>
                <button className="btn btn--outline btn--small" type="button" onClick={() => setMode('view')}>
                  Keep it
                </button>
              </div>
            </div>
          )}
          {mode === 'reschedule' && (
            <div>
              <h3>Choose a new time</h3>
              <SlotPicker
                key={round}
                source="/staff/availability"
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
                <button
                  className="btn btn--small"
                  type="button"
                  disabled={!slot || busy}
                  onClick={() =>
                    slot && send('reschedule', { slotId: slot.id }, 'The appointment has a new time.')
                  }
                >
                  {slot
                    ? `Move to ${formatShortDay(slot.startAt)}, ${formatTime(slot.startAt)}`
                    : 'Select a time first'}
                </button>
                <button className="btn btn--outline btn--small" type="button" onClick={() => setMode('view')}>
                  Keep the current time
                </button>
              </div>
            </div>
          )}

          <h3>History</h3>
          <Timeline events={data.events} />
          <h3>Messages</h3>
          {data.notifications.length > 0 ? (
            <PreviewList items={data.notifications} />
          ) : (
            <p className="hint">No previews exist for this example appointment.</p>
          )}
        </div>
      )}
    </Dialog>
  );
}
