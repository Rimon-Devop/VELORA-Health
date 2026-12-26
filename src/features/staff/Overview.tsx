import { link } from '@/lib/url';
import { useState } from 'react';
import { practitionerById } from '@/data/catalog';
import { useLoad } from '@/features/shared/hooks';
import { Problem } from '@/features/shared/ui';
import { api, messageOf, withQuery } from '@/lib/api';
import type { Overview as OverviewData, Report } from '@/lib/api-types';
import { statusLabel } from '@/lib/labels';
import { addDays, dayInstant, formatShortDay, formatTime, today } from '@/lib/time';
import { AppointmentDrawer } from './AppointmentDrawer';
import { Frame } from './Frame';
import { AppointmentTable, Panel } from './parts';

export default function Overview() {
  return (
    <Frame title="Clinic overview" intro="Explore the activity in your fictional workspace.">
      <Content />
    </Frame>
  );
}

function Content() {
  const { data, error, reload } = useLoad('overview', (signal) =>
    api<OverviewData>('/staff/overview', { signal }),
  );
  const [open, setOpen] = useState<string | null>(null);
  if (error) return <Problem onRetry={reload}>{messageOf(error)}</Problem>;
  if (!data) return <p className="loading">Loading…</p>;
  const date = today();
  return (
    <>
      {data.latest && (
        <p className="notice notice--row">
          <span>
            Your latest booking, <strong>{data.latest.reference}</strong>, is{' '}
            {statusLabel[data.latest.status].toLowerCase()} for {formatShortDay(data.latest.startAt)},{' '}
            {formatTime(data.latest.startAt)}.
          </span>
          <button
            className="btn btn--outline btn--small"
            type="button"
            onClick={() => setOpen(data.latest!.id)}
          >
            Open it
          </button>
        </p>
      )}
      <ul className="metrics">
        <li>
          <a href={link('/staff/appointments', { from: date, to: date })}>
            <span>Today</span>
            <strong>{data.today}</strong>
            <small>
              {data.today === 0 ? 'No appointments today' : 'Appointments, all statuses except cancelled'}
            </small>
          </a>
        </li>
        <li>
          <a href={link('/staff/appointments', { status: 'confirmed', from: date })}>
            <span>Upcoming</span>
            <strong>{data.upcoming}</strong>
            <small>Confirmed, not yet started</small>
          </a>
        </li>
        <li>
          <a href={link('/staff/activity')}>
            <span>Previews waiting</span>
            <strong>{data.previewsPending}</strong>
            <small>
              {data.previewsFailed > 0
                ? `${data.previewsFailed} failed and can be retried`
                : 'None have failed'}
            </small>
          </a>
        </li>
      </ul>
      <Panel
        title="Next in the queue"
        note="Checked-in and confirmed appointments, earliest first."
        actions={
          <a className="text-link" href={link('/staff/appointments')}>
            All appointments
          </a>
        }
      >
        {data.queue.length === 0 ? (
          <p>Nothing is scheduled.</p>
        ) : (
          <AppointmentTable items={data.queue} caption="Next appointments" onOpen={setOpen} />
        )}
      </Panel>
      <ReportPanel />
      {open && <AppointmentDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}

function ReportPanel() {
  const [period, setPeriod] = useState<'past' | 'next'>('next');
  const from = period === 'past' ? addDays(today(), -7) : today();
  const to = period === 'past' ? addDays(today(), -1) : addDays(today(), 13);
  const { data, error, reload } = useLoad(
    `${from}${to}`,
    (signal) => api<Report>(withQuery('/staff/report', { from, to }), { signal }),
    { keepPrevious: true },
  );
  const total = data ? Object.values(data.outcomes).reduce((a, b) => a + b, 0) : 0;
  return (
    <Panel
      title="Schedule use"
      note={`${formatShortDay(dayInstant(from))} to ${formatShortDay(dayInstant(to))}. Counted from the synthetic records in this workspace.`}
      actions={
        <div className="segmented" role="group" aria-label="Period">
          <button type="button" aria-pressed={period === 'past'} onClick={() => setPeriod('past')}>
            Last 7 days
          </button>
          <button type="button" aria-pressed={period === 'next'} onClick={() => setPeriod('next')}>
            Next 14 days
          </button>
        </div>
      }
    >
      {error ? (
        <Problem onRetry={reload}>{messageOf(error)}</Problem>
      ) : !data ? (
        <p className="loading">Counting…</p>
      ) : (
        <div className="report">
          <table className="records records--plain">
            <caption>Booked times by practitioner</caption>
            <thead>
              <tr>
                <th scope="col">Practitioner</th>
                <th scope="col" className="num">
                  Published times
                </th>
                <th scope="col" className="num">
                  Booked
                </th>
                <th scope="col" className="num">
                  Share
                </th>
              </tr>
            </thead>
            <tbody>
              {data.practitioners.map((row) => (
                <tr key={row.practitionerId}>
                  <th scope="row">{practitionerById(row.practitionerId).name}</th>
                  <td className="num">{row.offered}</td>
                  <td className="num">{row.booked}</td>
                  <td className="num">{Math.round((100 * row.booked) / row.offered)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="records records--plain">
            <caption>Appointments by current status</caption>
            <tbody>
              {(['confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'] as const).map((status) => (
                <tr key={status}>
                  <th scope="row">{statusLabel[status]}</th>
                  <td className="num">{data.outcomes[status]}</td>
                </tr>
              ))}
              <tr>
                <th scope="row">Total</th>
                <td className="num">
                  <strong>{total}</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
