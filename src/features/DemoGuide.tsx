import { useState } from 'react';
import { Dialog, FirstLoad, Problem } from '@/features/shared/ui';
import { useLoad } from '@/features/shared/hooks';
import { api, currentDemo, messageOf, startDemo } from '@/lib/api';
import { formatStamp } from '@/lib/time';

/** Shows the visitor's workspace and lets them start, reset or delete it. */
export default function DemoGuide() {
  const { data, error, loading, reload } = useLoad('demo', currentDemo);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<'reset' | 'delete' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (failure) {
      setProblem(messageOf(failure));
    } finally {
      setBusy(false);
      setAsking(null);
      reload();
    }
  }
  if (error && !data) return <Problem onRetry={reload}>{messageOf(error)}</Problem>;
  if (loading && !data) return <FirstLoad>Looking for your demo workspace…</FirstLoad>;
  return (
    <div className="demo-state">
      {problem && <Problem>{problem}</Problem>}
      {data ? (
        <>
          <h2>Your workspace is ready.</h2>
          <p role="status">
            {data.workspace}, removed after {formatStamp(data.expiresAt)}.
          </p>
          <div className="booking-actions">
            <button className="btn btn--outline btn--small" type="button" onClick={() => setAsking('reset')}>
              Start again
            </button>
            <button className="btn btn--danger btn--small" type="button" onClick={() => setAsking('delete')}>
              Delete my workspace
            </button>
          </div>
        </>
      ) : (
        <>
          <h2>Start your workspace.</h2>
          <p>It holds two fictional clinics, three weeks of times and about 30 example appointments.</p>
          <button className="btn" type="button" disabled={busy} onClick={() => run(() => startDemo(false))}>
            {busy ? 'Starting…' : 'Start the demo'}
          </button>
        </>
      )}
      {asking && (
        <Dialog
          title={asking === 'reset' ? 'Start again with new data?' : 'Delete your workspace?'}
          onClose={() => setAsking(null)}
        >
          <p>Your demo bookings and changes are deleted. Other visitors are not affected.</p>
          <div className="booking-actions">
            <button className="btn btn--outline" type="button" onClick={() => setAsking(null)}>
              Keep it
            </button>
            <button
              className="btn btn--danger"
              type="button"
              disabled={busy}
              onClick={() =>
                run(() => (asking === 'reset' ? startDemo(true) : api('/demo/session', { method: 'DELETE' })))
              }
            >
              {asking === 'reset' ? 'Start again' : 'Delete workspace'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
