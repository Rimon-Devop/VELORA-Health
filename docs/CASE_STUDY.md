# Case study: VELORA Health

**Type:** self-initiated concept by Sikder Creative Agency. Not client work. There are no users, so there are no business results to report.

## The question

Clinic websites often stop at a contact form, and booking demos often stop at a success message. Can one small project show both sides honestly: a calm public site, and the front desk that has to work with what it produces?

## Design

The direction is architectural and quiet: warm stone, deep green, navy, an elegant serif for headings and a plain sans-serif for everything practical. One reception with an arch appears throughout as the visual anchor. The staff workspace uses the same colours, but it is denser and has no decorative type, because people work there.

The writing avoids claims. There are no reviews, statistics or certificates, since a fictional clinic has none.

## Engineering

- **Trust in the confirmation.** The screen reads the stored booking back from the database. In a test, ten simultaneous requests for one time gave exactly one booking.
- **A lost connection is not a lost booking.** Repeating a request returns the first result instead of booking twice.
- **Safe public demo.** Every visitor has a private workspace that disappears after a day. The staff simulation needs no shared password.
- **Honest automation.** Messages pass through a real outbox with retries, and are labelled as previews.

## What testing found

- After losing a time to someone else, the review step could briefly hold the previous time. A fast click would have tried to book it. Data loaded for one selection is now never shown for another.
- Pressing “Sign in” before the page had finished loading made the browser submit the form itself, which could have put the password in the address. The form now uses POST and waits.
- The time picker and filters made the page jump while loading. Both now reserve their space.

## Limits

The public site runs its database inside each visitor's browser; the version with a server is not deployed. No one with a disability has tested it, and it is not built for real patient data.

## Role

Concept, design direction, development and testing: Noor Sikder Rimon.
