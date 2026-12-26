import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import type { ActivityEvent, AppointmentStatus, Notification } from '@/lib/api-types';
import { actorLabel, describeEvent, kindLabel, stateLabel, statusLabel } from '@/lib/labels';
import { BROWSER_EDITION } from '@/lib/edition';
import { formatStamp } from '@/lib/time';

/** Native modal dialog: the browser supplies the focus trap, Escape and focus return. */
export function Dialog({
  title,
  onClose,
  children,
  drawer = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={drawer ? 'dialog dialog--drawer' : 'dialog'}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === ref.current && onClose()}
    >
      <div className="dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          <button className="icon-btn" type="button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return <span className={`status status--${status}`}>{statusLabel[status]}</span>;
}

/** A wait that includes the one-time database download in the browser edition. */
export function FirstLoad({ children }: { children: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(BROWSER_EDITION), 1500);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p className="loading" role="status">
      {children}
      {slow && ' The first visit downloads a small demo database (about 6 MB).'}
    </p>
  );
}

export function Problem({
  children,
  onRetry,
  retry = 'Try again',
}: {
  children: ReactNode;
  onRetry?: () => void;
  retry?: string;
}) {
  return (
    <div className="notice notice--error" role="alert">
      <p>{children}</p>
      {onRetry && (
        <button className="btn btn--outline btn--small" type="button" onClick={onRetry}>
          {retry}
        </button>
      )}
    </div>
  );
}

export function Timeline({ events, showReference }: { events: ActivityEvent[]; showReference?: boolean }) {
  return (
    <ol className="timeline">
      {events.map((event) => (
        <li key={event.id}>
          <p>
            {showReference && event.reference && <strong>{event.reference} </strong>}
            {describeEvent(event)}
          </p>
          <small>
            {actorLabel[event.actor]}, <time dateTime={event.createdAt}>{formatStamp(event.createdAt)}</time>
          </small>
        </li>
      ))}
    </ol>
  );
}

function previewDetail(n: Notification) {
  switch (n.state) {
    case 'queued':
      return `Planned for ${formatStamp(n.scheduledAt)}`;
    case 'retry_scheduled':
      return `Attempt ${n.attempts} of ${n.maxAttempts} failed. Next try ${formatStamp(n.nextAttemptAt)}`;
    case 'failed':
      return `Failed after ${n.attempts} attempts: ${n.lastError ?? 'unknown reason'}`;
    case 'previewed':
      return `Created ${formatStamp(n.updatedAt)}`;
    default:
      return `Updated ${formatStamp(n.updatedAt)}`;
  }
}

export function PreviewList({
  items,
  action,
}: {
  items: Notification[];
  action?: (item: Notification) => ReactNode;
}) {
  return (
    <ul className="previews">
      {items.map((item) => (
        <li key={item.id}>
          <div className="preview-head">
            <p>
              <strong>{kindLabel[item.kind]}</strong>
              {item.reference && <span> {item.reference}</span>}
            </p>
            <span className={`status status--${item.state}`}>{stateLabel[item.state]}</span>
          </div>
          <small>{previewDetail(item)}</small>
          {item.body && (
            <details>
              <summary>Read the preview</summary>
              <div className="letter">
                <p>
                  <strong>{item.subject}</strong>
                </p>
                <p>{item.body}</p>
              </div>
            </details>
          )}
          {action?.(item)}
        </li>
      ))}
    </ul>
  );
}
