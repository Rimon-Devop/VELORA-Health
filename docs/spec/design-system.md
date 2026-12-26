# VELORA Health — Implementation-ready design system
**Sikder Creative Agency | Original premium healthcare experience**

The standalone reference HTML provides three design views. Open it privately in a browser. It is a concept, not production code; reproduce its art direction with original component architecture and the actual Muse photos. Do not retain the prototype toolbar, photo attribution overlay, placeholder monograms if approved portraits exist, or local-only simulated data code in production. Keep a small accurate independent-concept disclosure and footer credit. The public demo staff access should be explicit, unobtrusive and session scoped.

## Visual personality
Quiet confidence, architectural clarity, humane precision. The experience should look designed by an accomplished studio: photographic composition, typography, crafted details and functional spaces. Luxury signals are real materials, light, proportion and restraint. It is an accessible private outpatient clinic concept, not a hotel, cosmetic spa or flashy tech product.

| Token | Value | Usage |
|---|---|---|
| paper | #F4F3ED | Public canvas |
| navy | #1C3442 | Main ink, staff navigation, footer |
| primary | #285B55 | CTA, selected controls, links |
| accent | #487A75 | Nonessential accent only unless contrast verified |
| stone | #D9D4C9 | Dividers, neutral material |
| softGreen | #DFE5DB | Editorial split sections |
| white | #FFFFFF | Booking, staff, quick finder |
| muted text | #52615E | Secondary copy |
| error | #A03934 | Error text / icon, verify contrast |
| warning | #785517 | Attention, explicit status label |
| line | #D6D8CE | Borders, separators |
| focus | #A5804F or tested higher-contrast equivalent | visible keyboard ring; ensure contrast |
| maxWidth | 1440px | Bounded full public wrapper including gutters |
| base gap | 8px | 8/12/16/20/24/32/48/64/80/112 |

### Typography
Display headings: **Cormorant Garamond** 400, roman and italic sparingly. Selected over earlier Newsreader proposal because its fine proportions suit the approved architectural reference. Keep headline text legible; Cormorant only on editorial headings, never small text/forms/dashboard.
Body/navigation/UI: **Manrope** regular and bold. 16–18px body when possible, 14px secondary navigation, 12–13px meaningful labels (not tiny). Staff uses Manrope for titles and data. Verify OFL license and self-host optimized web font subsets; fallback Georgia for display and system sans for UI.
Desktop hero H1 100–121px at 1440, 0.87–1.0 line height depending on font; H2 64–80; H3 32–36. Mobile H1 64–72 max if it actually fits, H2 44–52; test small screens and zoom. Strong editorial two-line hierarchy; never overlap or clip. Do not force long nonresponsive headings. Hero exactly “Care, made clearer.” with second line italic teal. Body copy easy to read, not a low-contrast luxury aesthetic.

### Logo
Original typographic wordmark VELORA with smaller HEALTH tracking, plus minimal two-arc path motif as illustrated in preview. Color deep navy/teal; white reversed footer/staff. Simple geometry only. Ensure accessible name, favicon version, dark/light contrast. No red cross, medical accreditation or copied trademark. Real brand clearance not claimed.

### Public components
Header: 92px desktop, 73px mobile; mark left, meaningful primary nav center, dark-teal booking button right. Mobile uses accessible menu and immediate booking CTA in hero (optional nonobstructive persistent CTA after scroll).
Buttons: primary flat deep teal, no gradient; 50–56px height; 1px border; near-square corners (0–4px); arrow used sparingly and only with purposeful action, not as label replacement. Secondary outline/text control clear hover/focus. Form inputs min-height 44px, labels above, visible selected/disabled states; validation text tied to controls.
Hero: equal-ish editorial two columns (about 45/55), 5.2% gap, top spacing 42px, 6.2% outer margin at 1440. Left copy aligns center vertically. Right portrait/near-square photo A01 with focal point, min-height ~536px at desktop, proper crop. On mobile show copy, CTA and A02 wide crop below; write alt text, exact dimensions and responsive srcset. No fake photo captions in production; concept asset labeling belongs in about-demo and context when relevant.
Quick finder: independent white bar beneath hero, not floating glass panel over image. 4 columns intro/service/location/submit, compact on tablet, single stack mobile. Sends selected query into real booking.
Services: heading left large, brief supporting description right, six row-based interactive service entries with borders and visible selection; detail photograph dynamically changes A05–A10 and displays relevant copy and actual detail/book links. Keyboard controls with accessible text. Mobile stack list and current feature image; don't hide essential services.
First visit: soft green full-width split band, A03 full-height image left and editorial headline/right copy; A04 in detail page. Accessible arrival details.
Practitioner directory: 3 columns desktop, 2 tablet, 1–2 mobile where labels fit. Use A15–A22 portrait ratios and a consistent frame; no other person's face used. Each card shows fictional name, department, site and view-availability link. No padded fake star ratings or invented credentials. Home highlights 3 but directory contains 8 and filters. Ensure every entry reachable on mobile even if fewer homepage teasers.
Locations: two large landscape A11/A12 cards, site label and CTA beneath; A13 Garden Quarter interior detail, A01/A03 North detail. Use distinct actual Muse outputs for each; no real addresses/map pins. A14 optional editorial material detail (if visually appropriate, not filler).
FAQ: plain accessible accordion and search (not forced chatbot). Clear independent demo information. Footer: deep navy, simple wordmark, nav links, real demo links, “Independent fictional concept by Sikder Creative Agency.” No real contact phone/address; contact page provides non-sending administrative preview, explicit simulated help/no medical intake.

### Booking
Focused task experience: familiar site header, 4-step progress UI with inline text, strong page title and explanation. Main white card + soft-green summary (about 340px on desktop). Mobile stack; avoid sticky layers that obscure keyboard focus. Step 1 service options; step 2 location and practitioner or first available; step 3 real date/time options with timezone; step 4 synthetic profile and review; final confirmation with generated reference and real manage-demo link. Use actionable errors for missing requirements, stale slot, unavailable backend or expired workspace. Buttons stay disabled with explanation until valid, maintain choices on back, never simulate success in real product.

Availability controls: weekday + date, nonavailable disabled with explicit state, accessible list alternative, timezone visible. No small overcrowded time grid. Pre-submit transaction and revalidation server-side. Confirmation/reschedule states and calendar event copy do not expose private data. Keep selected-state color plus border/check and clear labels. Announce updates to assistive technology and manage focus deliberately.

### Staff product UI
Public demo launches staff simulation in same isolated workspace; distinguish actual privileged login. Desktop: quiet deep navy sidebar 240px, bright porcelain working canvas, white panels with fine borders. Manrope, 28–32px heading, compact but readable 12–14px data, tabular numbers. Navigation: Overview, Calendar, Appointments, Availability, Demo contacts, Activity, Settings. Prototype previews Calendar, Appointments, Availability and Activity; real product implements full approved navigation. Status words + accessible colors (confirmed teal, checked in warm, completed neutral, canceled red; never color alone).
Overview actual counts and actionable upcoming queue, no invented metrics; use three clear summary metrics rather than random decorative charts. Calendar: 5/7-day week, day view, consistent time grid on desktop with appointment blocks; accessible mobile agenda (no squeezed week grid or forced scroll), filters for practitioner/location, appointment detail panel with close button and focus return. Table filter, empty state, search, status, action menu and page navigation if needed. Availability manage blocks safely; state changes audit events. Notification activity preview, not delivery. No clinical note field.
Staff layout may be denser than public pages; preserve visual tone but productivity wins over decoration.

## Breakpoints and content
- 1440: full desktop layout; 1280–1440 wrapper, large hero, intentional 2-column, no wide empty strip.
- 1050–800: reduce nav gaps and heading scale; meaningful tablet layout, quick finder can form 2 columns.
- 800 and below: mobile nav, 1-column hero and services, responsive content images, 1–2 dir columns, 1-column location cards, staff agenda.
- 390 and 320: wrap long terms, no horizontal scrolling, single-column booking choices and labels, touch controls 44px design target.
- Use media queries and content-driven grid minmax; don't hide data simply to fix desktop overflow. Test longer copy and 200% zoom.
- Use optional motion in 150–250ms CSS transition, subtle on-hover controls and modest reveal below fold only if not hindering content. Respect reduced motion. Do not add heavy 3D or autoplay video.

## Image placement contract
Read asset-manifest.json and MUSE_IMAGE_BRIEF.md. A01 desktop hero, A02 mobile hero (same property), A03 first visit lounge, A04 corridor; A05–A10 exact department mapping, A11 North and A12 Garden exteriors, A13 Garden reception, A14 optional material accent, A15–A22 exact practitioner identities. Original source copied from user-supplied Muse ZIP only. Match filename stems and visually verify IDs even if Muse changes extension or name. Never infer identity from human appearance if manifest ambiguous; keep explicit fixture mapping and use labeled development initials if assets missing.

Prefer WebP/AVIF derived from approved original, resize responsive variants non-destructively, keep focal crop and safe face margins, no stretching, visible AI artifacts or forced fake logo overlays. Record source Muse, date, ID, edits, generation status and licenses/usage rights if supplied. No copied reference thumbnails in production. Check visual consistency of colors/material light and distinct clinician faces before release.

## UI states and acceptance
Every meaningful control has real action. Loading placeholders preserve layout; empty/disabled/unavailable states say what happened and offer recovery; toast/status text accessible. Dialog focus trap, escape close and return focus. Navigation is semantic; headings and labels purposeful. Accessibility target WCAG 2.2 AA, verify actual results. For forms, avoid placeholder as label. Test all approved breakpoints and focus with actual browser when available. Capture actual desktop/mobile production screenshots — do not substitute the private design prototype for evidence.

No final release if serious known security/booking/accessibility failures or required final assets missing. Document browser and asset limitations honestly.
