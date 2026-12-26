import { link } from '@/lib/url';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { useLoad } from '@/features/shared/hooks';
import { FirstLoad, Problem } from '@/features/shared/ui';
import { api, codeOf, currentDemo, messageOf, setStaffMode, staffMode, startDemo } from '@/lib/api';
import type { StaffSession } from '@/lib/api-types';
import { roleLabel } from '@/lib/labels';

const Session = createContext<StaffSession | null>(null);
export function useSession() {
  const session = useContext(Session);
  if (!session) throw new Error('useSession must be used inside Frame');
  return session;
}
/** Hides controls a role cannot use. The server checks every action again. */
export const useCan = () => {
  const { role } = useSession();
  return { operate: role !== 'viewer', schedule: role === 'admin' };
};

/** Opens the staff session for a screen and explains what to do when there is none. */
export function Frame({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad('session', async (signal) => {
    if (staffMode() === 'simulation' && !(await currentDemo())) return null;
    return (await api<{ session: StaffSession }>('/staff/session', { signal })).session;
  });

  async function start() {
    setBusy(true);
    setFailure(null);
    try {
      await startDemo(false);
      reload();
    } catch (problem) {
      setFailure(messageOf(problem));
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    setBusy(true);
    try {
      await api('/staff/logout', { method: 'POST', body: {} });
    } finally {
      setStaffMode('simulation');
      window.location.assign(link('/staff/login'));
    }
  }

  const ended = error !== null && codeOf(error) === 'STAFF_SESSION_EXPIRED';
  return (
    <>
      <header className="staff-head">
        <div>
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
        {data && (
          <div className="staff-session">
            <p>
              <strong>{data.mode === 'simulation' ? 'Fictional workspace' : data.name}</strong>
              <span>
                {data.mode === 'simulation' ? data.workspace : `${roleLabel[data.role]}, ${data.workspace}`}
              </span>
            </p>
            {data.mode === 'authorized' && (
              <button className="btn btn--outline btn--small" type="button" onClick={signOut} disabled={busy}>
                Sign out
              </button>
            )}
          </div>
        )}
      </header>

      {data ? (
        <Session value={data}>{children}</Session>
      ) : loading ? (
        <FirstLoad>Opening the workspace…</FirstLoad>
      ) : ended ? (
        <section className="panel start">
          <h2>Your staff session has ended.</h2>
          <p>Sign in again, or leave authorized access and use the public simulation.</p>
          <div className="booking-actions">
            <a className="btn" href={link('/staff/login')}>
              Sign in
            </a>
            <button
              className="btn btn--outline"
              type="button"
              onClick={() => {
                setStaffMode('simulation');
                reload();
              }}
            >
              Use the staff simulation
            </button>
          </div>
        </section>
      ) : error ? (
        <Problem onRetry={reload}>{messageOf(error)}</Problem>
      ) : (
        <section className="panel start">
          <h2>Start the staff simulation.</h2>
          <p>
            You get your own fictional clinic workspace with example appointments. It is private to this
            browser, gives no access to any other workspace, and is removed after 24 hours.
          </p>
          {failure && <Problem>{failure}</Problem>}
          <button className="btn" type="button" onClick={start} disabled={busy}>
            {busy ? 'Starting…' : 'Start staff simulation'}
          </button>
        </section>
      )}
    </>
  );
}
