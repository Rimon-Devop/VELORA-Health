export type AppointmentStatus = 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';
export type NotificationKind =
  'confirmation' | 'reminder' | 'rescheduled' | 'cancellation' | 'waitlist_offer';
export type NotificationState =
  'queued' | 'processing' | 'previewed' | 'retry_scheduled' | 'failed' | 'cancelled';
export type StaffRole = 'admin' | 'reception' | 'viewer';

export interface DemoSession {
  workspace: string;
  startedAt: string;
  expiresAt: string;
}
export interface StaffSession {
  mode: 'simulation' | 'authorized';
  role: StaffRole;
  name: string;
  workspace: string;
  expiresAt: string;
}
export interface Slot {
  id: string;
  practitionerId: string;
  locationId: string;
  startAt: string;
}
export interface Availability {
  days: { date: string; count: number }[];
  date: string | null;
  slots: Slot[];
}
export interface Contact {
  id: string;
  alias: string;
}
export interface Appointment {
  id: string;
  reference: string;
  status: AppointmentStatus;
  version: number;
  source: 'visitor' | 'fixture';
  serviceId: string;
  practitionerId: string;
  locationId: string;
  startAt: string;
  endAt: string;
  contact: string;
  createdAt: string;
}
export interface ActivityEvent {
  id: number;
  type:
    | 'booked'
    | 'rescheduled'
    | 'status_changed'
    | 'slot_blocked'
    | 'slot_opened'
    | 'shift_added'
    | 'shift_withdrawn';
  actor: 'visitor' | 'staff_simulation' | 'staff' | 'system';
  fromStatus: AppointmentStatus | null;
  toStatus: AppointmentStatus | null;
  details: {
    startAt?: string;
    fromStartAt?: string;
    endAt?: string;
    practitionerId?: string;
    locationId?: string;
  };
  reference: string | null;
  createdAt: string;
}
export interface Notification {
  id: string;
  kind: NotificationKind;
  state: NotificationState;
  attempts: number;
  maxAttempts: number;
  scheduledAt: string;
  nextAttemptAt: string;
  updatedAt: string;
  lastError: string | null;
  subject: string | null;
  body: string | null;
  reference: string | null;
}
export interface AppointmentDetail {
  appointment: Appointment;
  events: ActivityEvent[];
  notifications: Notification[];
}
export interface WaitlistEntry {
  id: string;
  contact: string;
  serviceId: string;
  locationId: string | null;
  practitionerId: string | null;
  status: 'waiting' | 'offered';
  offeredSlot: Slot | null;
  createdAt: string;
}
export interface Overview {
  today: number;
  upcoming: number;
  previewsPending: number;
  previewsFailed: number;
  queue: Appointment[];
  latest: Appointment | null;
}
export interface Shift {
  id: string;
  practitionerId: string;
  locationId: string;
  startAt: string;
  endAt: string;
}
export interface CalendarData {
  appointments: Appointment[];
  shifts: Shift[];
}
export interface ScheduleSlot {
  id: string;
  shiftId: string;
  startAt: string;
  state: 'open' | 'blocked';
  reference: string | null;
}
export interface ScheduleData {
  shifts: Shift[];
  slots: ScheduleSlot[];
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface ContactSummary extends Contact {
  upcoming: number;
  total: number;
}
export interface ReportRow {
  practitionerId: string;
  offered: number;
  booked: number;
}
export interface Report {
  from: string;
  to: string;
  practitioners: ReportRow[];
  outcomes: Record<AppointmentStatus, number>;
}
export interface ApiErrorBody {
  error: { code: string; message: string; requestId?: string };
}
