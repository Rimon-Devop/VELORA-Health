import { link } from '@/lib/url';
import { useEffect, useRef } from 'react';
import { Icon } from '@/components/Icon';
import { locationById, practitionerById, serviceById } from '@/data/catalog';
import { useLoad } from '@/features/shared/hooks';
import { PreviewList, Problem } from '@/features/shared/ui';
import { api, messageOf } from '@/lib/api';
import type { AppointmentDetail } from '@/lib/api-types';
import { formatFull, formatTime } from '@/lib/time';

/** Reads the booking back from the server, so this screen only ever shows a stored record. */
export function Confirmation({ reference }: { reference: string }) {
  const { data, error, reload } = useLoad(reference, (signal) =>
    api<AppointmentDetail>(`/appointments/${reference}`, { signal }),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [data]);

  if (error) {
    return (
      <div className="panel-narrow">
        <Problem onRetry={reload}>{messageOf(error)}</Problem>
        <a className="text-link" href={link('/book')}>
          Start another booking <Icon name="arrow-right" />
        </a>
      </div>
    );
  }
  if (!data) return <p className="loading">Loading your booking…</p>;

  const { appointment: a, notifications } = data;
  return (
    <section className="confirmation">
      <div>
        <h2 ref={heading} tabIndex={-1}>
          {a.status === 'confirmed' ? 'Demo appointment confirmed.' : 'Your demo appointment.'}
        </h2>
        <p>Your fictional booking is saved in this demo workspace.</p>
        <p className="reference">
          <span>Booking reference</span>
          <strong>{a.reference}</strong>
        </p>
        <dl className="facts">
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
            <dt>When</dt>
            <dd>
              {formatFull(a.startAt)}, {formatTime(a.startAt)} (Europe/Amsterdam)
            </dd>
          </div>
          <div>
            <dt>Demo profile</dt>
            <dd>{a.contact}</dd>
          </div>
        </dl>
        <div className="booking-actions">
          <a className="btn" href={link(`/appointment/manage#${a.reference}`)}>
            Manage demo appointment
          </a>
          <a className="btn btn--outline" href={link('/staff')}>
            Open staff simulation
          </a>
        </div>
      </div>
      <aside>
        <h3>Messages</h3>
        <p>No real message is sent. These are previews of what a clinic could send.</p>
        <PreviewList items={notifications} />
      </aside>
    </section>
  );
}
