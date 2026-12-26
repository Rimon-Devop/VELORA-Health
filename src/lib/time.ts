import { CLINIC_TIME_ZONE } from '@/data/catalog';

/** All instants travel as UTC ISO strings and are shown in clinic-local time. */
type Instant = string | Date;
const toDate = (value: Instant) => (typeof value === 'string' ? new Date(value) : value);

const formatter = (options: Intl.DateTimeFormatOptions, locale = 'en-GB') => {
  const format = new Intl.DateTimeFormat(locale, { timeZone: CLINIC_TIME_ZONE, ...options });
  return (value: Instant) => format.format(toDate(value));
};

/** Clinic-local calendar date as YYYY-MM-DD. */
export const clinicDate = formatter({ year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA');
export const formatTime = formatter({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const formatDay = formatter({ weekday: 'long', day: 'numeric', month: 'long' });
export const formatShortDay = formatter({ weekday: 'short', day: 'numeric', month: 'short' });
export const formatFull = formatter({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const formatStamp = formatter({
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const today = () => clinicDate(new Date());

/** Calendar arithmetic on YYYY-MM-DD, independent of any time zone. */
export function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
/** ISO weekday, 1 = Monday. */
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
export const startOfWeek = (date: string) => addDays(date, 1 - weekday(date));
/** Noon UTC falls on the same calendar date in Amsterdam, so labels cannot slip a day. */
export const dayInstant = (date: string) => `${date}T12:00:00Z`;

/** Minutes after clinic-local midnight, for placing blocks on the calendar grid. */
export function minuteOfDay(value: Instant) {
  const [hours = 0, minutes = 0] = formatTime(value).split(':').map(Number);
  return hours * 60 + minutes;
}
