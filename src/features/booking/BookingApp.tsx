import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import {
  locationById,
  locationsForService,
  practitionerById,
  practitionersForService,
  serviceById,
  services,
  SLOT_MINUTES,
  type ServiceId,
} from '@/data/catalog';
import { SlotPicker } from '@/features/shared/SlotPicker';
import { navigate, useLoad, useRequestKey, useUrl } from '@/features/shared/hooks';
import { Problem } from '@/features/shared/ui';
import { api, codeOf, ensureDemo, messageOf, startDemo, withQuery } from '@/lib/api';
import type { Appointment, Availability, Contact } from '@/lib/api-types';
import { clinicDate, formatFull, formatTime } from '@/lib/time';
import { Confirmation } from './Confirmation';
import { JoinWaitlist } from './Waitlist';

const STEPS = ['Service', 'Clinic & practitioner', 'Time', 'Review'] as const;
const REFERENCE = /^VH-[A-Z0-9]{6}$/;

export default function BookingApp() {
  const { ready, params, hash } = useUrl();
  if (!ready) return <p className="loading">Loading the booking form…</p>;
  if (REFERENCE.test(hash)) return <Confirmation reference={hash} />;
  return <BookingForm params={params} />;
}

/** Reads the selection from the address bar and drops anything that does not fit together. */
function readSelection(params: URLSearchParams) {
  const service = services.find((s) => s.id === params.get('service'));
  const team = service ? practitionersForService(service.id as ServiceId) : [];
  const practitioner = team.find((p) => p.id === params.get('practitioner'));
  const clinics = service ? locationsForService(service.id as ServiceId) : [];
  const wanted = params.get('location');
  const location =
    clinics.find((l) => l.id === (practitioner?.location ?? wanted)) ??
    (clinics.length === 1 ? clinics[0] : undefined);
  const dateText = params.get('date');
  const date = service && dateText && /^\d{4}-\d\d-\d\d$/.test(dateText) ? dateText : null;
  const slot = service ? params.get('slot') : null;
  const asked = Number(params.get('step') ?? (service ? (slot ? 4 : 2) : 1));
  const furthest = !service ? 1 : slot ? 4 : 3;
  const step = Math.min(Math.max(Number.isInteger(asked) ? asked : 1, 1), furthest) - 1;
  return { service, practitioner, location, clinics, date, slot, step, preferred: wanted };
}

function BookingForm({ params }: { params: URLSearchParams }) {
  const { service, practitioner, location, clinics, date, slot, step, preferred } = readSelection(params);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [contactId, setContactId] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const requestKey = useRequestKey();

  // Move focus to the new step's heading, but not on first load.
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current !== step) heading.current?.focus();
    shownStep.current = step;
  }, [step]);

  const review = useLoad(step === 3 && !expired ? `${slot}|${date}` : null, async (signal) => {
    await ensureDemo();
    const query = { service: service?.id, practitioner: practitioner?.id, date };
    const [{ contacts }, { slots }] = await Promise.all([
      api<{ contacts: Contact[] }>('/contacts', { signal }),
      api<Availability>(withQuery('/availability', query), { signal }),
    ]);
    return { contacts, slot: slots.find((s) => s.id === slot) ?? null };
  });
  const chosen = review.data?.slot ?? null;
  const contacts = review.data?.contacts ?? [];
  const contact = contacts.find((c) => c.id === contactId) ?? contacts[0];

  function go(next: number, change: Record<string, string | null> = {}) {
    setError(null);
    setNotice(null);
    navigate({ ...change, step: String(next + 1) });
  }
  const choose = (change: Record<string, string | null>) => {
    setError(null);
    navigate({ ...change, step: String(step + 1) }, { replace: true });
  };

  function next() {
    if (step === 0) return service ? go(1) : setError('Choose a service to continue.');
    if (step === 1) return go(2);
    if (step === 2) return slot ? go(3) : setError('Choose a time to continue.');
  }

  async function confirm() {
    if (!chosen || !contact || !service || busy) return;
    setBusy(true);
    setError(null);
    const payload = { slotId: chosen.id, serviceId: service.id, contactId: contact.id };
    try {
      const { appointment } = await api<{ appointment: Appointment }>('/appointments', {
        method: 'POST',
        body: { ...payload, key: requestKey(payload) },
      });
      navigate(
        { service: null, location: null, practitioner: null, date: null, slot: null, step: null },
        { replace: true, hash: appointment.reference },
      );
      window.scrollTo(0, 0);
    } catch (failure) {
      const code = codeOf(failure);
      if (code === 'SESSION_EXPIRED') setExpired(true);
      else if (code === 'SLOT_UNAVAILABLE' || code === 'SLOT_NOT_FOUND') backToTimes();
      else if (code === 'NETWORK') {
        setError(
          'We couldn’t reach the demo service. Your selection is retained. Trying again cannot create a second booking.',
        );
      } else if (code === 'SERVICE_UNAVAILABLE') {
        setError('The demo booking service is temporarily unavailable. No appointment has been created.');
      } else if (code === 'INTERNAL') {
        setError(
          'We couldn’t save the demo appointment. Your previous selection is retained. Please try again.',
        );
      } else setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }
  function backToTimes() {
    navigate({ slot: null, step: '3' }, { replace: true });
    setNotice('This time has just become unavailable. Choose another time.');
  }

  async function restart() {
    setBusy(true);
    try {
      await startDemo(true);
      setExpired(false);
      setError(null);
      navigate({ slot: null, date: null, step: '3' }, { replace: true });
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  const team = service
    ? practitionersForService(service.id as ServiceId).filter((p) => !location || p.location === location.id)
    : [];

  return (
    <div className="booking-shell">
      <section className="booking-main" aria-label="Booking">
        <ol className="steps">
          {STEPS.map((label, index) => (
            <li
              key={label}
              aria-current={index === step ? 'step' : undefined}
              data-done={index < step || undefined}
            >
              <span aria-hidden="true">{index < step ? <Icon name="check" /> : index + 1}</span>
              {index < step ? (
                <button type="button" onClick={() => go(index)}>
                  {label}
                  <span className="sr-only"> (done, change)</span>
                </button>
              ) : (
                <span>{label}</span>
              )}
            </li>
          ))}
        </ol>

        {expired ? (
          <div className="step">
            <h2>Your demo session has expired.</h2>
            <p>No appointment was created. Start a new demo to view fresh availability.</p>
            <button className="btn" type="button" onClick={restart} disabled={busy}>
              Start a new demo
            </button>
            {error && <Problem>{error}</Problem>}
          </div>
        ) : (
          <>
            {step === 0 && (
              <div className="step">
                <h2 ref={heading} tabIndex={-1}>
                  Choose a service.
                </h2>
                <p>Select the department you would like to explore.</p>
                <fieldset className="choices">
                  <legend className="sr-only">Service</legend>
                  {services.map((item) => (
                    <label key={item.id} className="choice">
                      <input
                        type="radio"
                        name="service"
                        checked={service?.id === item.id}
                        onChange={() =>
                          // A practitioner who also works in the new department stays selected.
                          choose(
                            practitioner?.services.includes(item.id)
                              ? { service: item.id }
                              : {
                                  service: item.id,
                                  location: preferred,
                                  practitioner: null,
                                  date: null,
                                  slot: null,
                                },
                          )
                        }
                      />
                      <strong>{item.title}</strong>
                      <span>{item.summary}</span>
                    </label>
                  ))}
                </fieldset>
              </div>
            )}

            {step === 1 && service && (
              <div className="step">
                <h2 ref={heading} tabIndex={-1}>
                  Where would you like to visit?
                </h2>
                <p>Choose a fictional clinic and a practitioner preference.</p>
                <fieldset className="choices">
                  <legend>Clinic</legend>
                  {clinics.length > 1 && (
                    <label className="choice">
                      <input
                        type="radio"
                        name="location"
                        checked={!location}
                        onChange={() =>
                          choose({ location: null, practitioner: null, date: null, slot: null })
                        }
                      />
                      <strong>Either clinic</strong>
                      <span>See times at both locations.</span>
                    </label>
                  )}
                  {clinics.map((item) => (
                    <label key={item.id} className="choice">
                      <input
                        type="radio"
                        name="location"
                        checked={location?.id === item.id}
                        onChange={() =>
                          choose({ location: item.id, practitioner: null, date: null, slot: null })
                        }
                      />
                      <strong>{item.name}</strong>
                      <span>{item.summary}</span>
                    </label>
                  ))}
                </fieldset>
                {clinics.length === 1 && (
                  <p className="hint">
                    {service.title} is available at {clinics[0]!.name} only.
                  </p>
                )}
                <fieldset className="choices">
                  <legend>Practitioner</legend>
                  <label className="choice">
                    <input
                      type="radio"
                      name="practitioner"
                      checked={!practitioner}
                      onChange={() => choose({ practitioner: null, date: null, slot: null })}
                    />
                    <strong>First available practitioner</strong>
                    <span>Every free time, earliest first.</span>
                  </label>
                  {team.map((person) => (
                    <label key={person.id} className="choice">
                      <input
                        type="radio"
                        name="practitioner"
                        checked={practitioner?.id === person.id}
                        onChange={() => choose({ practitioner: person.id, date: null, slot: null })}
                      />
                      <strong>{person.name}</strong>
                      <span>{locationById(person.location).name}</span>
                    </label>
                  ))}
                </fieldset>
              </div>
            )}

            {step === 2 && service && (
              <div className="step">
                <h2 ref={heading} tabIndex={-1}>
                  Choose a date and time.
                </h2>
                <p>Selecting a time does not reserve it until your booking is confirmed.</p>
                {notice && <Problem>{notice}</Problem>}
                <SlotPicker
                  key={`${service.id}|${location?.id}|${practitioner?.id}`}
                  source="/availability"
                  filter={{
                    service: service.id,
                    ...(location && { location: location.id }),
                    ...(practitioner && { practitioner: practitioner.id }),
                  }}
                  date={date}
                  onDate={(value) => choose({ date: value, slot: null })}
                  selected={slot}
                  onSelect={(value) => {
                    setNotice(null);
                    choose({ slot: value.id, date: date ?? clinicDate(value.startAt) });
                  }}
                  prepare={ensureDemo}
                >
                  <JoinWaitlist
                    service={service.id}
                    location={location?.id ?? null}
                    practitioner={practitioner?.id ?? null}
                  />
                </SlotPicker>
              </div>
            )}

            {step === 3 && service && (
              <div className="step">
                <h2 ref={heading} tabIndex={-1}>
                  Review your demo booking.
                </h2>
                <p>Select a synthetic profile. Do not enter real contact or health information.</p>
                {review.error ? (
                  <Problem onRetry={review.reload}>{messageOf(review.error)}</Problem>
                ) : !review.data ? (
                  <p className="loading" role="status">
                    Checking this time…
                  </p>
                ) : !chosen ? (
                  <Problem onRetry={() => go(2, { slot: null })} retry="Choose another time">
                    This time is no longer available.
                  </Problem>
                ) : (
                  <>
                    <dl className="facts">
                      <Fact label="Service">{service.title}</Fact>
                      <Fact label="Practitioner">{practitionerById(chosen.practitionerId).name}</Fact>
                      <Fact label="Clinic">{locationById(chosen.locationId).name}</Fact>
                      <Fact label="Date">{formatFull(chosen.startAt)}</Fact>
                      <Fact label="Time">
                        {formatTime(chosen.startAt)}, {SLOT_MINUTES} minutes (Europe/Amsterdam)
                      </Fact>
                    </dl>
                    <div className="field">
                      <label htmlFor="contact">Demo profile</label>
                      <select
                        id="contact"
                        value={contact?.id ?? ''}
                        onChange={(event) => setContactId(event.target.value)}
                      >
                        {contacts.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.alias}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
            )}

            {error && <Problem>{error}</Problem>}
            <div className="booking-actions">
              {step > 0 && (
                <button className="btn btn--outline" type="button" onClick={() => go(step - 1)}>
                  <Icon name="arrow-left" /> Back
                </button>
              )}
              {step < 3 ? (
                <button className="btn" type="button" onClick={next}>
                  Continue <Icon name="arrow-right" />
                </button>
              ) : (
                <button className="btn" type="button" onClick={confirm} disabled={!chosen || busy}>
                  {busy ? 'Confirming…' : 'Confirm demo booking'}
                </button>
              )}
            </div>
          </>
        )}
      </section>

      <aside className="booking-summary" aria-label="Your choices">
        <h2>Your visit</h2>
        <dl>
          <Fact label="Service">{service ? serviceById(service.id).title : 'Not selected'}</Fact>
          <Fact label="Clinic">
            {chosen
              ? locationById(chosen.locationId).name
              : location
                ? location.name
                : service
                  ? 'Either clinic'
                  : 'Not selected'}
          </Fact>
          <Fact label="Practitioner">
            {chosen
              ? practitionerById(chosen.practitionerId).name
              : practitioner
                ? practitioner.name
                : service
                  ? 'First available'
                  : 'Not selected'}
          </Fact>
          <Fact label="Date and time">
            {chosen
              ? `${formatFull(chosen.startAt)}, ${formatTime(chosen.startAt)}`
              : slot
                ? 'Selected'
                : 'Not selected'}
          </Fact>
        </dl>
        <p>This is a fictional clinic. No real appointment is made and no personal details are collected.</p>
      </aside>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
