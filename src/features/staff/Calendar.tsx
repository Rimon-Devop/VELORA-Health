import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { locationById, practitionerById, serviceById } from '@/data/catalog';
import { navigate, useLoad, useMedia, useUrl } from '@/features/shared/hooks';
import { Problem, StatusBadge } from '@/features/shared/ui';
import { api, messageOf, withQuery } from '@/lib/api';
import type { Appointment, CalendarData, Shift } from '@/lib/api-types';
import { statusLabel } from '@/lib/labels';
import {
  addDays,
  clinicDate,
  dayInstant,
  formatDay,
  formatShortDay,
  formatTime,
  minuteOfDay,
  startOfWeek,
  today,
  weekday,
} from '@/lib/time';
import { AppointmentDrawer } from './AppointmentDrawer';
import { Frame } from './Frame';
import { locationOptions, Panel, practitionerOptions, Select } from './parts';

export default function Calendar() {
  return (
    <Frame title="Appointment calendar" intro="Review availability and scheduled demo appointments.">
      <Content />
    </Frame>
  );
}

const VIEWS = ['week', 'day', 'agenda'] as const;
type View = (typeof VIEWS)[number];

function Content() {
  const { params } = useUrl();
  const narrow = useMedia('(max-width: 800px)');
  const [open, setOpen] = useState<string | null>(null);

  const asked = params.get('date');
  // At the weekend the coming week is more useful than the one that just ended.
  const start = weekday(today()) > 5 ? addDays(startOfWeek(today()), 7) : today();
  const date = asked && /^\d{4}-\d\d-\d\d$/.test(asked) ? asked : start;
  const view: View = VIEWS.find((v) => v === params.get('view')) ?? 'week';
  const location = params.get('location') ?? '';
  const practitioner = params.get('practitioner') ?? '';
  const single = view === 'day';
  const from = single ? date : startOfWeek(date);
  const to = single ? date : addDays(from, 6);
  const step = single ? 1 : 7;

  const path = withQuery('/staff/calendar', { from, to, location, practitioner });
  const { data, error, loading, reload } = useLoad(path, (signal) => api<CalendarData>(path, { signal }), {
    keepPrevious: true,
  });
  const set = (change: Record<string, string | null>) => navigate(change, { replace: true });

  const days = Array.from({ length: single ? 1 : 7 }, (_, i) => addDays(from, i)).filter(
    (day, i) => single || i < 5 || data?.shifts.some((s) => clinicDate(s.startAt) === day),
  );
  const title = single
    ? formatDay(dayInstant(date))
    : `${formatShortDay(dayInstant(from))} to ${formatShortDay(dayInstant(to))}`;

  return (
    <Panel
      title={title}
      note="Clinic local time (Europe/Amsterdam). Cancelled appointments are not shown."
      actions={
        <div className="cal-nav">
          <button
            className="icon-btn"
            type="button"
            aria-label={single ? 'Previous day' : 'Previous week'}
            onClick={() => set({ date: addDays(date, -step) })}
          >
            <Icon name="arrow-left" />
          </button>
          <button className="btn btn--outline btn--small" type="button" onClick={() => set({ date: null })}>
            {weekday(today()) > 5 && !single ? 'Coming week' : 'Today'}
          </button>
          <button
            className="icon-btn"
            type="button"
            aria-label={single ? 'Next day' : 'Next week'}
            onClick={() => set({ date: addDays(date, step) })}
          >
            <Icon name="arrow-right" />
          </button>
        </div>
      }
    >
      <div className="filters">
        <Select
          id="cal-location"
          label="Location"
          value={location}
          onChange={(v) => set({ location: v })}
          options={locationOptions}
        />
        <Select
          id="cal-practitioner"
          label="Practitioner"
          value={practitioner}
          onChange={(v) => set({ practitioner: v })}
          options={practitionerOptions}
        />
        <div className="segmented" role="group" aria-label="View">
          {VIEWS.filter((v) => !narrow || v !== 'agenda').map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => set({ view: v === 'week' ? null : v })}
            >
              {v[0]!.toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {error && !data ? (
        <Problem onRetry={reload}>{messageOf(error)}</Problem>
      ) : !data ? (
        <p className="loading">Loading the calendar…</p>
      ) : (
        <div aria-busy={loading}>
          {narrow || view === 'agenda' ? (
            <Agenda days={days} data={data} onOpen={setOpen} />
          ) : (
            <Grid days={days} data={data} showShifts={practitioner !== ''} onOpen={setOpen} />
          )}
        </div>
      )}
      {open && <AppointmentDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </Panel>
  );
}

function Agenda({
  days,
  data,
  onOpen,
}: {
  days: string[];
  data: CalendarData;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="agenda">
      {days.map((day) => {
        const items = data.appointments.filter((a) => clinicDate(a.startAt) === day);
        const onDuty = new Set(
          data.shifts.filter((s) => clinicDate(s.startAt) === day).map((s) => s.practitionerId),
        ).size;
        return (
          <section key={day} aria-labelledby={`day-${day}`}>
            <h3 id={`day-${day}`}>
              {formatDay(dayInstant(day))}
              <small>
                {onDuty === 0
                  ? 'No shifts'
                  : onDuty === 1
                    ? '1 practitioner on duty'
                    : `${onDuty} practitioners on duty`}
              </small>
            </h3>
            {items.length === 0 ? (
              <p>No appointments.</p>
            ) : (
              <ul>
                {items.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => onOpen(a.id)}>
                      <strong>{formatTime(a.startAt)}</strong>
                      <span>
                        {serviceById(a.serviceId).title}
                        <small>
                          {practitionerById(a.practitionerId).name}, {locationById(a.locationId).name}
                        </small>
                      </span>
                      <StatusBadge status={a.status} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

const HOUR = 88;

/** Places appointments that overlap in time next to each other. */
function lanes(items: Appointment[]) {
  const placed: { item: Appointment; lane: number; of: number }[] = [];
  let cluster: typeof placed = [];
  let clusterEnd = 0;
  const close = () => {
    const of = Math.max(0, ...cluster.map((p) => p.lane)) + 1;
    for (const p of cluster) p.of = of;
    placed.push(...cluster);
    cluster = [];
  };
  for (const item of items) {
    const start = minuteOfDay(item.startAt);
    if (start >= clusterEnd) close();
    const busy = new Set(cluster.filter((p) => minuteOfDay(p.item.endAt) > start).map((p) => p.lane));
    let lane = 0;
    while (busy.has(lane)) lane++;
    cluster.push({ item, lane, of: 1 });
    clusterEnd = Math.max(clusterEnd, minuteOfDay(item.endAt));
  }
  close();
  return placed;
}

function Grid({
  days,
  data,
  showShifts,
  onOpen,
}: {
  days: string[];
  data: CalendarData;
  showShifts: boolean;
  onOpen: (id: string) => void;
}) {
  const spans: Pick<Shift, 'startAt' | 'endAt'>[] = [...data.shifts, ...data.appointments];
  const first = Math.min(9, ...spans.map((s) => Math.floor(minuteOfDay(s.startAt) / 60)));
  const last = Math.max(17, ...spans.map((s) => Math.ceil(minuteOfDay(s.endAt) / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const place = (item: { startAt: string; endAt: string }) => ({
    top: ((minuteOfDay(item.startAt) - first * 60) / 60) * HOUR,
    height: ((minuteOfDay(item.endAt) - minuteOfDay(item.startAt)) / 60) * HOUR,
  });
  return (
    <div className="cal-grid" style={{ gridTemplateColumns: `64px repeat(${days.length}, minmax(0, 1fr))` }}>
      <div className="cal-corner" aria-hidden="true" />
      {days.map((day) => (
        <h3 key={day} data-today={day === today() || undefined}>
          {formatShortDay(dayInstant(day))}
        </h3>
      ))}
      <div className="cal-hours" aria-hidden="true">
        {hours.map((hour) => (
          <span key={hour} style={{ height: HOUR }}>
            {String(hour).padStart(2, '0')}:00
          </span>
        ))}
      </div>
      {days.map((day) => {
        const items = data.appointments.filter((a) => clinicDate(a.startAt) === day);
        return (
          <div
            key={day}
            className="cal-day"
            style={{ height: hours.length * HOUR, backgroundSize: `100% ${HOUR}px` }}
          >
            {showShifts &&
              data.shifts
                .filter((s) => clinicDate(s.startAt) === day)
                .map((s) => (
                  <div key={s.id} className="cal-shift" style={place(s)}>
                    <span className="sr-only">
                      On duty {formatTime(s.startAt)} to {formatTime(s.endAt)}
                    </span>
                  </div>
                ))}
            {items.length === 0 && <p className="sr-only">No appointments</p>}
            {lanes(items).map(({ item, lane, of }) => (
              <button
                key={item.id}
                type="button"
                className={`cal-event cal-event--${item.status}`}
                style={{ ...place(item), left: `${(100 * lane) / of}%`, width: `${100 / of}%` }}
                onClick={() => onOpen(item.id)}
              >
                <strong>
                  {formatTime(item.startAt)} {serviceById(item.serviceId).title}
                </strong>
                <span>
                  {of > 1
                    ? practitionerById(item.practitionerId).name.replace('Dr. ', '')
                    : practitionerById(item.practitionerId).name}
                  <span className={of > 1 ? 'sr-only' : undefined}>
                    , {statusLabel[item.status].toLowerCase()}
                  </span>
                </span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
