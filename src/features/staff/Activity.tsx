import { useState } from 'react';
import { navigate, useLoad, useUrl } from '@/features/shared/hooks';
import { PreviewList, Problem, Timeline } from '@/features/shared/ui';
import { api, messageOf, withQuery } from '@/lib/api';
import type { ActivityEvent, Notification, Page } from '@/lib/api-types';
import { Frame, useCan } from './Frame';
import { Pager, Panel, Select } from './parts';

export default function Activity() {
  return (
    <Frame title="Appointment and notification events" intro="Review status changes and simulated delivery.">
      <Content />
    </Frame>
  );
}

const STATES = [
  { value: '', label: 'All previews' },
  { value: 'queued', label: 'Queued' },
  { value: 'retry_scheduled', label: 'Retry scheduled' },
  { value: 'failed', label: 'Failed' },
  { value: 'previewed', label: 'Previewed' },
  { value: 'cancelled', label: 'No longer needed' },
];

function Content() {
  const { params } = useUrl();
  const can = useCan();
  const state = STATES.find((s) => s.value === params.get('state'))?.value ?? '';
  const previewPage = Math.max(1, Number(params.get('previews')) || 1);
  const eventPage = Math.max(1, Number(params.get('events')) || 1);
  const previewPath = withQuery('/staff/notifications', { state, page: previewPage });
  const eventPath = withQuery('/staff/activity', { page: eventPage });
  const previews = useLoad(previewPath, (signal) => api<Page<Notification>>(previewPath, { signal }), {
    keepPrevious: true,
  });
  const events = useLoad(eventPath, (signal) => api<Page<ActivityEvent>>(eventPath, { signal }), {
    keepPrevious: true,
  });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setResult(null);
    setProblem(null);
    try {
      setResult(await work());
    } catch (failure) {
      setProblem(messageOf(failure));
    } finally {
      setBusy(false);
      previews.reload();
    }
  }
  const process = (earlyReminders: boolean) =>
    run(async () => {
      const { processed, failed } = await api<{ processed: number; failed: number }>(
        '/staff/notifications/process',
        {
          method: 'POST',
          body: { earlyReminders },
        },
      );
      if (processed === 0) return 'Nothing is due right now.';
      return `${processed} processed: ${processed - failed} previewed, ${failed} failed.`;
    });
  const retry = (item: Notification) =>
    run(async () => {
      await api(`/staff/notifications/${item.id}/retry`, { method: 'POST', body: {} });
      return 'The preview was put back in the queue and processed.';
    });

  return (
    <div className="two-col">
      <Panel
        title="Notification previews"
        note="No email or text message is ever sent. Due items are also processed every five minutes."
      >
        <div className="filters">
          <Select
            id="state"
            label="State"
            value={state}
            onChange={(v) => navigate({ state: v, previews: null }, { replace: true })}
            options={STATES}
          />
          {can.operate && (
            <div className="filter-actions">
              <button className="btn btn--small" type="button" disabled={busy} onClick={() => process(false)}>
                Process due previews
              </button>
              <button
                className="btn btn--outline btn--small"
                type="button"
                disabled={busy}
                onClick={() => process(true)}
              >
                Preview reminders early
              </button>
            </div>
          )}
        </div>
        <div aria-live="polite">{result && <p className="notice">{result}</p>}</div>
        {problem && <Problem>{problem}</Problem>}
        {previews.error && !previews.data ? (
          <Problem onRetry={previews.reload}>{messageOf(previews.error)}</Problem>
        ) : !previews.data ? (
          <p className="loading">Loading previews…</p>
        ) : previews.data.items.length === 0 ? (
          <div className="empty">
            <h3>No previews in this state.</h3>
          </div>
        ) : (
          <>
            <PreviewList
              items={previews.data.items}
              action={(item) =>
                can.operate &&
                (item.state === 'failed' || item.state === 'retry_scheduled') && (
                  <button
                    className="btn btn--outline btn--small"
                    type="button"
                    disabled={busy}
                    onClick={() => retry(item)}
                  >
                    Retry now
                  </button>
                )
              }
            />
            <Pager
              label="Preview pages"
              {...previews.data}
              onPage={(n) => navigate({ previews: String(n) })}
            />
          </>
        )}
      </Panel>
      <Panel title="Activity" note="Newest first. Entries cannot be edited.">
        {events.error && !events.data ? (
          <Problem onRetry={events.reload}>{messageOf(events.error)}</Problem>
        ) : !events.data ? (
          <p className="loading">Loading activity…</p>
        ) : (
          <>
            <Timeline events={events.data.items} showReference />
            <Pager label="Activity pages" {...events.data} onPage={(n) => navigate({ events: String(n) })} />
          </>
        )}
      </Panel>
    </div>
  );
}
