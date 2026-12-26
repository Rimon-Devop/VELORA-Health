import { useId, useState } from 'react';
import { Icon } from '@/components/Icon';
import { locationById, practitionerById } from '@/data/catalog';
import { api, messageOf, withQuery } from '@/lib/api';
import type { Availability, Slot } from '@/lib/api-types';
import {
  addDays,
  dayInstant,
  formatDay,
  formatShortDay,
  formatTime,
  minuteOfDay,
  startOfWeek,
  today,
} from '@/lib/time';
import { useLoad } from './hooks';
import { FirstLoad, Problem } from './ui';

export interface SlotFilter {
  service: string;
  location?: string;
  practitioner?: string;
}
interface Props {
  source: '/availability' | '/staff/availability';
  filter: SlotFilter;
  date: string | null;
  onDate: (date: string) => void;
  selected: string | null;
  onSelect: (slot: Slot) => void;
  /** Runs before the first request, for example to start a demo workspace. */
  prepare?: () => Promise<unknown>;
  /** Shown when there is nothing to pick at all. */
  empty?: React.ReactNode;
  /** Shown below the times once they are known, so that their arrival cannot move it under a finger. */
  children?: React.ReactNode;
}

/** Real free times: a week of days with counts, then the times of the chosen day. */
export function SlotPicker({
  source,
  filter,
  date,
  onDate,
  selected,
  onSelect,
  prepare,
  empty,
  children,
}: Props) {
  const name = useId();
  const query = withQuery(source, { ...filter, date });
  const { data, error, loading, reload } = useLoad(
    query,
    async (signal) => {
      await prepare?.();
      return api<Availability>(query, { signal });
    },
    { keepPrevious: true },
  );
  const activeDate = date ?? data?.date ?? null;
  const [week, setWeek] = useState<string | null>(null);

  if (error) {
    return (
      <Problem onRetry={reload} retry="Refresh available times">
        {messageOf(error)}
      </Problem>
    );
  }
  if (!data) return <FirstLoad>Loading available times…</FirstLoad>;
  if (data.days.length === 0) {
    return (
      <>
        <div className="notice" role="status">
          <p>
            No example times are available for this selection. Try another date, practitioner or location.
          </p>
          {empty}
        </div>
        {children}
      </>
    );
  }

  const counts = new Map(data.days.map((d) => [d.date, d.count]));
  const firstWeek = startOfWeek(today());
  const lastWeek = startOfWeek(data.days.at(-1)!.date);
  const shown = week ?? startOfWeek(activeDate ?? data.days[0]!.date);
  // Saturday and Sunday only take up space when a shift was published on them.
  const days = Array.from({ length: 7 }, (_, i) => addDays(shown, i)).filter(
    (d, i) => i < 5 || counts.has(d),
  );
  const oneClinic = new Set(data.slots.map((s) => s.locationId)).size < 2 && Boolean(filter.location);
  // While another day loads, the previous day's times must not appear under its heading.
  const stale = data.date !== activeDate;
  const slots = stale ? [] : data.slots;
  const groups = [
    { label: 'Morning', slots: slots.filter((s) => minuteOfDay(s.startAt) < 720) },
    { label: 'Afternoon', slots: slots.filter((s) => minuteOfDay(s.startAt) >= 720) },
  ].filter((group) => group.slots.length > 0);

  return (
    <>
      <div className="slot-picker" aria-busy={loading}>
        <div className="week-nav">
          <button
            className="icon-btn"
            type="button"
            aria-label="Previous week"
            disabled={shown <= firstWeek}
            onClick={() => setWeek(addDays(shown, -7))}
          >
            <Icon name="arrow-left" />
          </button>
          <p aria-live="polite">
            {formatShortDay(dayInstant(shown))} to {formatShortDay(dayInstant(addDays(shown, 6)))}
          </p>
          <button
            className="icon-btn"
            type="button"
            aria-label="Next week"
            disabled={shown >= lastWeek}
            onClick={() => setWeek(addDays(shown, 7))}
          >
            <Icon name="arrow-right" />
          </button>
        </div>
        <div className="days" role="group" aria-label="Date">
          {days.map((day) => {
            const count = counts.get(day) ?? 0;
            const [weekdayName = '', ...rest] = formatShortDay(dayInstant(day)).replace(',', '').split(' ');
            return (
              <button
                key={day}
                type="button"
                className="day"
                aria-pressed={day === activeDate}
                disabled={count === 0}
                onClick={() => onDate(day)}
              >
                <span>{weekdayName}</span>
                <strong>{rest.join(' ')}</strong>
                <small>{count === 0 ? 'No times' : count === 1 ? '1 time' : `${count} times`}</small>
              </button>
            );
          })}
        </div>

        {activeDate && (
          <fieldset className="times">
            <legend>{formatDay(dayInstant(activeDate))}, clinic local time (Europe/Amsterdam)</legend>
            {stale && <p role="status">Loading times…</p>}
            {groups.length === 0 && !stale && !loading && (
              <p role="status">No free times are left on this day. Choose another date.</p>
            )}
            {groups.map((group) => (
              <div key={group.label}>
                <h3>{group.label}</h3>
                <div className="time-grid">
                  {group.slots.map((slot) => (
                    <label key={slot.id} className="time">
                      <input
                        type="radio"
                        name={name}
                        value={slot.id}
                        checked={slot.id === selected}
                        onChange={() => onSelect(slot)}
                      />
                      <strong>{formatTime(slot.startAt)}</strong>
                      {!filter.practitioner && <small>{practitionerById(slot.practitionerId).name}</small>}
                      {!oneClinic && !filter.practitioner && (
                        <small>{locationById(slot.locationId).name}</small>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>
        )}
      </div>
      {children}
    </>
  );
}
