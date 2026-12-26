import { link } from '@/lib/url';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { locationById, practitionerById, practitioners } from '@/data/catalog';
import { navigate, useLoad, useUrl } from '@/features/shared/hooks';
import { Dialog, Problem } from '@/features/shared/ui';
import { api, messageOf, withQuery } from '@/lib/api';
import type { ScheduleData, ScheduleSlot, Shift } from '@/lib/api-types';
import {
  addDays,
  dayInstant,
  formatDay,
  formatShortDay,
  formatTime,
  startOfWeek,
  today,
  weekday,
} from '@/lib/time';
import { Frame, useCan } from './Frame';
import { Panel, Select } from './parts';

export default function Availability() {
  return (
    <Frame title="Schedule availability" intro="Manage future example shifts and blocked slots.">
      <Content />
    </Frame>
  );
}

const TIMES = Array.from(
  { length: 27 },
  (_, i) => `${String(7 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
);
const past = (instant: string) => new Date(instant).getTime() <= Date.now();

function Content() {
  const { params } = useUrl();
  const can = useCan();
  const person = practitioners.find((p) => p.id === params.get('practitioner')) ?? practitioners[0]!;
  const base = params.get('week') ?? today();
  const week = startOfWeek(/^\d{4}-\d\d-\d\d$/.test(base) ? base : today());
  const from = params.get('week') || weekday(today()) < 6 ? week : addDays(week, 7);
  const path = withQuery('/staff/schedule', { practitioner: person.id, from, to: addDays(from, 6) });
  const { data, error, loading, reload } = useLoad(path, (signal) => api<ScheduleData>(path, { signal }), {
    keepPrevious: true,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState<Shift | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (change: Record<string, string | null>) => {
    setProblem(null);
    setDone(null);
    navigate(change, { replace: true });
  };

  async function run(work: () => Promise<unknown>, message: string) {
    setBusy(true);
    setProblem(null);
    setDone(null);
    try {
      await work();
      setDone(message);
      return true;
    } catch (failure) {
      setProblem(messageOf(failure));
      return false;
    } finally {
      setBusy(false);
      reload();
    }
  }
  const toggle = (slot: ScheduleSlot) =>
    run(
      () => api(`/staff/slots/${slot.id}`, { method: 'POST', body: { blocked: slot.state === 'open' } }),
      `${formatShortDay(slot.startAt)}, ${formatTime(slot.startAt)} is now ${slot.state === 'open' ? 'blocked' : 'open'}.`,
    );
  const bookedIn = (shift: Shift) => data?.slots.filter((s) => s.shiftId === shift.id && s.reference) ?? [];

  return (
    <>
      <Panel
        title={`${formatShortDay(dayInstant(from))} to ${formatShortDay(dayInstant(addDays(from, 6)))}`}
        note="Appointments last 30 minutes. Clinic local time (Europe/Amsterdam)."
        actions={
          <div className="cal-nav">
            <button
              className="icon-btn"
              type="button"
              aria-label="Previous week"
              onClick={() => set({ week: addDays(from, -7) })}
            >
              <Icon name="arrow-left" />
            </button>
            <button
              className="icon-btn"
              type="button"
              aria-label="Next week"
              onClick={() => set({ week: addDays(from, 7) })}
            >
              <Icon name="arrow-right" />
            </button>
          </div>
        }
      >
        <div className="filters">
          <Select
            id="practitioner"
            label="Practitioner"
            value={person.id}
            onChange={(v) => set({ practitioner: v })}
            options={practitioners.map((p) => ({ value: p.id, label: p.name }))}
          />
          <p className="legend">
            <span className="slot-key slot-key--open">Open</span>
            <span className="slot-key slot-key--booked">Booked</span>
            <span className="slot-key slot-key--blocked">Blocked</span>
          </p>
        </div>
        <div aria-live="polite">{done && <p className="notice">{done}</p>}</div>
        {problem && <Problem>{problem}</Problem>}
        {!can.schedule && <p className="hint">Only an administrator can change the schedule.</p>}
        {error ? (
          <Problem onRetry={reload}>{messageOf(error)}</Problem>
        ) : !data ? (
          <p className="loading">Loading the schedule…</p>
        ) : data.shifts.length === 0 ? (
          <div className="empty">
            <h3>No shifts are published for {person.name} this week.</h3>
          </div>
        ) : (
          <ul className="shifts" aria-busy={loading}>
            {data.shifts.map((shift) => (
              <li key={shift.id}>
                <div className="shift-head">
                  <h3>
                    {formatDay(shift.startAt)}
                    <small>
                      {formatTime(shift.startAt)} to {formatTime(shift.endAt)},{' '}
                      {locationById(shift.locationId).name}
                    </small>
                  </h3>
                  {can.schedule && !past(shift.startAt) && (
                    <button
                      className="btn btn--outline btn--small"
                      type="button"
                      onClick={() => setWithdrawing(shift)}
                    >
                      Withdraw shift
                      <span className="sr-only">
                        {' '}
                        on {formatDay(shift.startAt)} at {formatTime(shift.startAt)}
                      </span>
                    </button>
                  )}
                </div>
                <ul className="slots">
                  {data.slots
                    .filter((s) => s.shiftId === shift.id)
                    .map((s) => {
                      const time = formatTime(s.startAt);
                      if (s.reference) {
                        return (
                          <li key={s.id}>
                            <a
                              className="slot slot--booked"
                              href={link('/staff/appointments', { q: s.reference })}
                            >
                              <strong>{time}</strong>
                              <small>{s.reference}</small>
                            </a>
                          </li>
                        );
                      }
                      const fixed = past(s.startAt) || !can.schedule;
                      return (
                        <li key={s.id}>
                          <button
                            type="button"
                            className={`slot slot--${s.state}`}
                            disabled={fixed || busy}
                            onClick={() => toggle(s)}
                          >
                            <strong>{time}</strong>{' '}
                            <small>
                              {past(s.startAt) ? 'Past' : s.state === 'open' ? 'Open' : 'Blocked'}
                              {!fixed && (
                                <span className="sr-only">
                                  ({s.state === 'open' ? 'block this time' : 'reopen this time'})
                                </span>
                              )}
                            </small>
                          </button>
                        </li>
                      );
                    })}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {can.schedule && (
        <AddShift
          key={person.id}
          practitionerId={person.id}
          locationId={person.location}
          busy={busy}
          onAdd={async (body) => {
            const added = await run(
              () => api('/staff/shifts', { method: 'POST', body }),
              `Shift added on ${formatDay(dayInstant(body.date))}, ${body.start} to ${body.end}.`,
            );
            if (added) navigate({ week: startOfWeek(body.date) }, { replace: true });
          }}
        />
      )}

      {withdrawing && (
        <Dialog title="Withdraw this shift?" onClose={() => setWithdrawing(null)}>
          <p>
            {practitionerById(withdrawing.practitionerId).name}, {formatDay(withdrawing.startAt)},{' '}
            {formatTime(withdrawing.startAt)} to {formatTime(withdrawing.endAt)}.
          </p>
          {bookedIn(withdrawing).length > 0 ? (
            <div className="notice notice--warning">
              <p>
                This shift has live bookings:{' '}
                {bookedIn(withdrawing)
                  .map((s) => `${s.reference} at ${formatTime(s.startAt)}`)
                  .join(', ')}
                . Reschedule or cancel them first.
              </p>
            </div>
          ) : (
            <p>Its times will no longer be offered. You can publish the same hours again later.</p>
          )}
          <div className="booking-actions">
            <button className="btn btn--outline" type="button" onClick={() => setWithdrawing(null)}>
              Keep the shift
            </button>
            {bookedIn(withdrawing).length === 0 && (
              <button
                className="btn btn--danger"
                type="button"
                disabled={busy}
                onClick={async () => {
                  const shift = withdrawing;
                  setWithdrawing(null);
                  await run(() => api(`/staff/shifts/${shift.id}`, { method: 'DELETE' }), 'Shift withdrawn.');
                }}
              >
                Withdraw shift
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}

interface NewShift {
  practitionerId: string;
  locationId: string;
  date: string;
  start: string;
  end: string;
}
function AddShift({
  practitionerId,
  locationId,
  busy,
  onAdd,
}: {
  practitionerId: string;
  locationId: string;
  busy: boolean;
  onAdd: (shift: NewShift) => Promise<void>;
}) {
  const [date, setDate] = useState(() => addDays(today(), 1));
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('12:00');
  const [problem, setProblem] = useState<string | null>(null);
  const times = TIMES.map((t) => ({ value: t, label: t }));
  return (
    <Panel
      title="Add a shift"
      note={`For ${practitionerById(practitionerId).name} at ${locationById(locationId).name}, up to 60 days ahead.`}
    >
      <form
        className="filters"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          if (!date) return setProblem('Choose a date.');
          if (end <= start) return setProblem('The end time must be later than the start time.');
          setProblem(null);
          await onAdd({ practitionerId, locationId, date, start, end });
        }}
      >
        <div className="control">
          <label htmlFor="shift-date">Date</label>
          <input
            id="shift-date"
            type="date"
            value={date}
            min={addDays(today(), 1)}
            max={addDays(today(), 60)}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <Select
          id="shift-start"
          label="Start"
          value={start}
          onChange={setStart}
          options={times.slice(0, -1)}
        />
        <Select id="shift-end" label="End" value={end} onChange={setEnd} options={times.slice(1)} />
        <button className="btn btn--small" type="submit" disabled={busy}>
          Add shift
        </button>
      </form>
      {problem && <Problem>{problem}</Problem>}
    </Panel>
  );
}
