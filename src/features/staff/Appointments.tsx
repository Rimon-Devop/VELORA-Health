import { link } from '@/lib/url';
import { useEffect, useState } from 'react';
import { services } from '@/data/catalog';
import { navigate, useLoad, useUrl } from '@/features/shared/hooks';
import { Problem } from '@/features/shared/ui';
import { api, messageOf, withQuery } from '@/lib/api';
import type { Appointment, AppointmentStatus, Page } from '@/lib/api-types';
import { statusLabel } from '@/lib/labels';
import { today } from '@/lib/time';
import { AppointmentDrawer } from './AppointmentDrawer';
import { Frame } from './Frame';
import { AppointmentTable, locationOptions, Pager, Panel, practitionerOptions, Select } from './parts';

export default function Appointments() {
  return (
    <Frame title="Appointment queue" intro="Filter and manage fictional bookings.">
      <Content />
    </Frame>
  );
}

const FILTERS = ['q', 'status', 'service', 'location', 'practitioner', 'contact', 'from', 'to'] as const;
const statusOptions = [
  { value: '', label: 'Any status' },
  ...Object.entries(statusLabel).map(([value, label]) => ({ value: value as AppointmentStatus, label })),
];

function Content() {
  const { params } = useUrl();
  const [open, setOpen] = useState<string | null>(null);
  const [search, setSearch] = useState(params.get('q') ?? '');
  const filters = Object.fromEntries(FILTERS.map((name) => [name, params.get(name) ?? '']));
  const active = FILTERS.some((name) => filters[name]);
  // The queue opens at today. Searches and contact links look through everything.
  const showAll = params.get('from') === 'all' || Boolean(filters.q || filters.contact);
  if (filters.from === 'all' || (!filters.from && !showAll)) filters.from = showAll ? '' : today();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const sort = params.get('sort') === 'desc' ? 'desc' : 'asc';
  const path = withQuery('/staff/appointments', { ...filters, sort, page });
  const { data, error, loading, reload } = useLoad(
    path,
    (signal) => api<Page<Appointment>>(path, { signal }),
    { keepPrevious: true },
  );
  const set = (name: string, value: string) => navigate({ [name]: value, page: null }, { replace: true });

  // Search follows typing after a short pause.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.trim() !== (new URLSearchParams(window.location.search).get('q') ?? '')) {
        navigate({ q: search.trim(), page: null }, { replace: true });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  function clear() {
    setSearch('');
    navigate({ ...Object.fromEntries(FILTERS.map((name) => [name, null])), page: null }, { replace: true });
  }

  return (
    <Panel
      title="Appointments"
      note={
        <span role="status">
          {data ? (data.total === 1 ? '1 appointment' : `${data.total} appointments`) : 'Loading'}
          {filters.contact && ' for one demo contact'}
          {data && !active && ' from today'}
        </span>
      }
      actions={
        active ? (
          <button className="btn btn--outline btn--small" type="button" onClick={clear}>
            Clear filters
          </button>
        ) : (
          <button className="btn btn--outline btn--small" type="button" onClick={() => set('from', 'all')}>
            Include past appointments
          </button>
        )
      }
    >
      <div className="filters">
        <div className="control">
          <label htmlFor="q">Reference or contact</label>
          <input
            id="q"
            type="search"
            value={search}
            maxLength={40}
            autoComplete="off"
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Select
          id="status"
          label="Status"
          value={filters.status!}
          onChange={(v) => set('status', v)}
          options={statusOptions}
        />
        <Select
          id="service"
          label="Service"
          value={filters.service!}
          onChange={(v) => set('service', v)}
          options={[
            { value: '', label: 'All services' },
            ...services.map((s) => ({ value: s.id, label: s.title })),
          ]}
        />
        <Select
          id="location"
          label="Location"
          value={filters.location!}
          onChange={(v) => set('location', v)}
          options={locationOptions}
        />
        <Select
          id="practitioner"
          label="Practitioner"
          value={filters.practitioner!}
          onChange={(v) => set('practitioner', v)}
          options={practitionerOptions}
        />
        <div className="control">
          <label htmlFor="from">From</label>
          <input
            id="from"
            type="date"
            value={filters.from}
            onChange={(event) => set('from', event.target.value || 'all')}
          />
        </div>
        <div className="control">
          <label htmlFor="to">Until</label>
          <input id="to" type="date" value={filters.to} onChange={(event) => set('to', event.target.value)} />
        </div>
        <Select
          id="sort"
          label="Order"
          value={sort}
          onChange={(v) => set('sort', v)}
          options={[
            { value: 'asc', label: 'Earliest first' },
            { value: 'desc', label: 'Latest first' },
          ]}
        />
      </div>
      {error ? (
        <Problem onRetry={reload}>{messageOf(error)}</Problem>
      ) : !data ? (
        <p className="loading">Loading appointments…</p>
      ) : data.items.length === 0 ? (
        <div className="empty">
          <h3>No appointments match these filters.</h3>
          <div className="booking-actions">
            <button className="btn btn--small" type="button" onClick={clear}>
              Clear filters
            </button>
            <a className="btn btn--outline btn--small" href={link('/book')}>
              Make a demo booking
            </a>
          </div>
        </div>
      ) : (
        <div aria-busy={loading}>
          <AppointmentTable items={data.items} caption="Appointments matching the filters" onOpen={setOpen} />
          <Pager label="Appointment pages" {...data} onPage={(n) => navigate({ page: String(n) })} />
        </div>
      )}
      {open && <AppointmentDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </Panel>
  );
}
