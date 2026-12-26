import { link } from '@/lib/url';
import { useState } from 'react';
import { CLINIC_TIME_ZONE, SLOT_MINUTES } from '@/data/catalog';
import { Dialog, Problem } from '@/features/shared/ui';
import { messageOf, startDemo } from '@/lib/api';
import { roleLabel } from '@/lib/labels';
import { formatStamp } from '@/lib/time';
import { Frame, useSession } from './Frame';
import { Panel } from './parts';

export default function Settings() {
  return (
    <Frame title="Demo workspace settings" intro="Manage or reset your isolated fictional workspace.">
      <Content />
    </Frame>
  );
}

function Content() {
  const session = useSession();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function reset() {
    setBusy(true);
    setProblem(null);
    try {
      await startDemo(true);
      window.location.assign(link('/staff'));
    } catch (failure) {
      setProblem(messageOf(failure));
      setBusy(false);
      setAsking(false);
    }
  }
  return (
    <>
      <Panel title="Workspace">
        <dl className="facts">
          <div>
            <dt>Workspace</dt>
            <dd>{session.workspace}</dd>
          </div>
          <div>
            <dt>Access</dt>
            <dd>
              {session.mode === 'simulation'
                ? 'Public staff simulation'
                : `Authorized staff, ${roleLabel[session.role].toLowerCase()}`}
            </dd>
          </div>
          <div>
            <dt>{session.mode === 'simulation' ? 'Removed after' : 'Signed in until'}</dt>
            <dd>{formatStamp(session.expiresAt)}</dd>
          </div>
          <div>
            <dt>Time zone</dt>
            <dd>{CLINIC_TIME_ZONE}</dd>
          </div>
          <div>
            <dt>Appointment length</dt>
            <dd>{SLOT_MINUTES} minutes</dd>
          </div>
        </dl>
      </Panel>
      {session.mode === 'simulation' && (
        <Panel
          title="Reset the demo"
          note="Deletes every booking and change in this workspace, then starts again with new example data."
        >
          {problem && <Problem>{problem}</Problem>}
          <button className="btn btn--danger btn--small" type="button" onClick={() => setAsking(true)}>
            Reset demo workspace
          </button>
        </Panel>
      )}
      <Panel title="Guide">
        <p>
          The <a href={link('/demo')}>guided demo</a> walks through a booking from both sides.{' '}
          <a href={link('/about-demo')}>About this demo</a> explains what is real and what is not.
        </p>
      </Panel>
      {asking && (
        <Dialog title="Reset this demo workspace?" onClose={() => setAsking(false)}>
          <p>
            Your demo bookings, status changes and schedule edits are deleted. Other visitors’ workspaces are
            not affected.
          </p>
          <div className="booking-actions">
            <button className="btn btn--outline" type="button" onClick={() => setAsking(false)}>
              Keep my workspace
            </button>
            <button className="btn btn--danger" type="button" disabled={busy} onClick={reset}>
              {busy ? 'Resetting…' : 'Reset and start again'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
