import type { ReactNode } from 'react';
import { locationById, locations, practitionerById, practitioners, serviceById } from '@/data/catalog';
import { StatusBadge } from '@/features/shared/ui';
import type { Appointment } from '@/lib/api-types';
import { formatShortDay, formatTime } from '@/lib/time';

export function Panel({
  title,
  note,
  actions,
  children,
}: {
  title: string;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

interface SelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}
export function Select({ id, label, value, onChange, options }: SelectProps) {
  return (
    <div className="control">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
export const locationOptions = [
  { value: '', label: 'All locations' },
  ...locations.map((l) => ({ value: l.id, label: l.name })),
];
export const practitionerOptions = [
  { value: '', label: 'All practitioners' },
  ...practitioners.map((p) => ({ value: p.id, label: p.name })),
];

export function AppointmentTable({
  items,
  caption,
  onOpen,
}: {
  items: Appointment[];
  caption: string;
  onOpen: (id: string) => void;
}) {
  return (
    <table className="records">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Reference</th>
          <th scope="col">When</th>
          <th scope="col">Service</th>
          <th scope="col">Practitioner</th>
          <th scope="col">Demo contact</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {items.map((a) => (
          <tr key={a.id}>
            <th scope="row">
              <button className="row-link" type="button" onClick={() => onOpen(a.id)}>
                {a.reference}
              </button>
              {a.source === 'visitor' && <span className="tag">Your booking</span>}
            </th>
            <td>
              {formatShortDay(a.startAt)}, {formatTime(a.startAt)}
            </td>
            <td>{serviceById(a.serviceId).title}</td>
            <td>
              {practitionerById(a.practitionerId).name}
              <small>{locationById(a.locationId).name}</small>
            </td>
            <td>{a.contact}</td>
            <td>
              <StatusBadge status={a.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Pager({
  page,
  pageSize,
  total,
  label,
  onPage,
}: {
  label: string;
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages < 2) return null;
  return (
    <nav className="pager" aria-label={label}>
      <button
        className="btn btn--outline btn--small"
        type="button"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </button>
      <p>
        Page {page} of {pages}
      </p>
      <button
        className="btn btn--outline btn--small"
        type="button"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
