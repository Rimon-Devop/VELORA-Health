import { locationById, practitionerById } from '@/data/catalog';
import type {
  ActivityEvent,
  AppointmentStatus,
  NotificationKind,
  NotificationState,
  StaffRole,
} from './api-types';
import { formatShortDay, formatTime } from './time';

export const statusLabel: Record<AppointmentStatus, string> = {
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
};
export const kindLabel: Record<NotificationKind, string> = {
  confirmation: 'Confirmation preview',
  reminder: 'Reminder preview',
  rescheduled: 'New time preview',
  cancellation: 'Cancellation preview',
  waitlist_offer: 'Waiting-list preview',
};
export const stateLabel: Record<NotificationState, string> = {
  queued: 'Queued',
  processing: 'Processing',
  previewed: 'Previewed',
  retry_scheduled: 'Retry scheduled',
  failed: 'Failed',
  cancelled: 'No longer needed',
};
export const actorLabel: Record<ActivityEvent['actor'], string> = {
  visitor: 'Demo visitor',
  staff_simulation: 'Staff simulation',
  staff: 'Staff',
  system: 'Demo fixture',
};
export const roleLabel: Record<StaffRole, string> = {
  admin: 'Administrator',
  reception: 'Reception',
  viewer: 'Read-only',
};

const when = (instant?: string) => (instant ? `${formatShortDay(instant)}, ${formatTime(instant)}` : '');

export function describeEvent({ type, toStatus, details }: ActivityEvent): string {
  const who = details.practitionerId ? practitionerById(details.practitionerId).name : '';
  const where = details.locationId ? locationById(details.locationId).name : '';
  switch (type) {
    case 'booked':
      return `Booked for ${when(details.startAt)}`;
    case 'rescheduled':
      return `Moved from ${when(details.fromStartAt)} to ${when(details.startAt)}`;
    case 'status_changed':
      return `Changed to ${toStatus ? statusLabel[toStatus].toLowerCase() : 'another status'}`;
    case 'slot_blocked':
      return `Blocked ${when(details.startAt)} for ${who}`;
    case 'slot_opened':
      return `Reopened ${when(details.startAt)} for ${who}`;
    case 'shift_added':
      return `Added a shift for ${who} at ${where}, ${when(details.startAt)}`;
    case 'shift_withdrawn':
      return `Withdrew a shift for ${who} at ${where}, ${when(details.startAt)}`;
  }
}
