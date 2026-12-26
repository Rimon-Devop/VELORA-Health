/** Every error a client can receive. Messages never contain internal details. */
const catalogue = {
  INVALID_REQUEST: [400, 'The request was not valid.'],
  BAD_ORIGIN: [403, 'This request did not come from the VELORA site.'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Send JSON.'],
  PAYLOAD_TOO_LARGE: [413, 'The request was too large.'],
  NOT_FOUND: [404, 'Not found.'],
  METHOD_NOT_ALLOWED: [405, 'Method not allowed.'],
  RATE_LIMITED: [429, 'Too many requests. Wait a minute and try again.'],
  SERVICE_UNAVAILABLE: [503, 'The demo booking service is temporarily unavailable.'],
  INTERNAL: [500, 'Something went wrong. Nothing was changed.'],

  SESSION_EXPIRED: [401, 'Your demo session has expired. Start a new demo to view fresh availability.'],
  STAFF_SESSION_EXPIRED: [401, 'Your staff session has ended. Sign in again.'],
  INVALID_CREDENTIALS: [401, 'The email or password is not correct.'],
  FORBIDDEN: [403, 'Your role does not allow this action.'],
  NOT_A_MEMBER: [403, 'This account has no active staff membership.'],
  STAFF_AUTH_UNAVAILABLE: [503, 'Authorized staff access is not configured in this environment.'],
  DEMO_CAPACITY: [503, 'All demo workspaces are in use. Try again in a few minutes.'],
  WORKSPACE_LIMIT: [409, 'This demo workspace has reached its limit. Reset the demo to continue.'],

  SLOT_NOT_FOUND: [404, 'That time could not be found in your workspace.'],
  CONTACT_NOT_FOUND: [404, 'That demo profile could not be found in your workspace.'],
  APPOINTMENT_NOT_FOUND: [404, 'That appointment could not be found in your workspace.'],
  SHIFT_NOT_FOUND: [404, 'That shift could not be found in your workspace.'],
  WAITLIST_NOT_FOUND: [404, 'That waiting-list entry is no longer active.'],
  SLOT_UNAVAILABLE: [409, 'This time has just become unavailable. Choose another time.'],
  CONTACT_CONFLICT: [409, 'This demo profile already has an appointment at that time.'],
  INVALID_ASSIGNMENT: [409, 'That practitioner, department and clinic do not go together.'],
  INVALID_TRANSITION: [409, 'This change is not possible for the appointment’s current status.'],
  TOO_EARLY: [409, 'This status can only be set once the appointment time has come.'],
  STALE_VERSION: [409, 'This appointment changed in the meantime. The latest details are shown now.'],
  SAME_SLOT: [409, 'That is the current time of this appointment. Choose a different one.'],
  IDEMPOTENCY_MISMATCH: [409, 'This request key was already used for a different request.'],
  SLOT_IN_PAST: [409, 'Times in the past cannot be changed.'],
  SLOT_BOOKED: [409, 'This time has a booking. Reschedule or cancel the appointment first.'],
  SHIFT_HAS_BOOKINGS: [409, 'This shift has live bookings. Reschedule or cancel them first.'],
  SHIFT_OVERLAP: [409, 'This practitioner already has a shift during that time.'],
  SHIFT_DATE_RANGE: [409, 'Choose a date from tomorrow up to 60 days ahead.'],
  SHIFT_TIME_RANGE: [409, 'Shifts run on the half hour between 07:00 and 20:00, for 30 minutes to 10 hours.'],
  INVALID_LOCAL_TIME: [409, 'That clinic time does not exist because the clocks change on this date.'],
  NOTIFICATION_NOT_RETRYABLE: [409, 'Only failed or waiting previews can be retried.'],
} as const satisfies Record<string, readonly [number, string]>;

export type ErrorCode = keyof typeof catalogue;
export const isErrorCode = (value: string): value is ErrorCode => Object.hasOwn(catalogue, value);

export class ApiError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode) {
    super(catalogue[code][1]);
    this.status = catalogue[code][0];
  }
}
