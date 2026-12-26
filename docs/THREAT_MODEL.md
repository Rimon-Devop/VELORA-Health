# Threat model

Scope: the demo as built. It holds no personal data, so the main risks are visitors reaching each other's workspaces, a visitor reaching the authorized staff area, abuse of a free public backend, and misleading people into thinking the clinic is real.

| Risk                                               | What prevents it                                                                                                                        | Checked by                                      |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Reading or changing another workspace              | The workspace comes from the session token, never from the request. Queries run under row-level security. Functions filter by workspace | DB tests, browser test with a second visitor    |
| Public simulation used to reach authorized data    | Separate cookies, separate tables and separate context functions. The `x-velora-mode` header only selects which cookie is read          | DB tests                                        |
| Staff exceeding their role                         | Role checks inside the database functions. The interface only hides the controls                                                        | DB tests per role, browser test                 |
| Direct writes with the application's database role | `velora_app` can select under row-level security and execute listed functions. It has no insert, update or delete rights                | DB tests                                        |
| Session theft                                      | Random 256-bit tokens, stored hashed. HttpOnly, SameSite=Strict, and Secure with the `__Host-` prefix on HTTPS                          | DB tests for cookie attributes                  |
| Cross-site requests                                | SameSite=Strict, an Origin check on writes, JSON bodies only                                                                            | DB tests                                        |
| Script injection                                   | React and Astro escape output, there is no free-text input that is stored, and a Content Security Policy uses script hashes             | Build output; violations fail the browser tests |
| Password in the address bar                        | The login form uses POST and stays disabled until its script has loaded                                                                 | Browser test                                    |
| Password guessing                                  | 8 login attempts per 15 minutes per address, one message for every failure                                                              | DB tests                                        |
| Flooding the free backend                          | Rate limits, a limit of 300 live demo workspaces, expiry after 24 hours, request size limits, statement timeouts                        | DB tests                                        |
| Double booking and replays                         | Unique indexes and idempotency keys                                                                                                     | DB test with ten simultaneous requests          |
| Leaking internals in errors or logs                | Fixed public messages. Logs contain the route and error class, not cookies, bodies or references                                        | DB test for connection failures                 |
| Being mistaken for a real clinic                   | Notice on every page, no contact form, no real message channel, `noindex` by default                                                    | Browser test                                    |

## Browser edition on GitHub Pages

There is no shared backend to flood or break into, and no other visitor's data to reach. Visitors own the database in their browser and can change it with developer tools; that affects only themselves. The session token lies next to that database instead of in an HttpOnly cookie. GitHub Pages cannot send `X-Frame-Options`, so another site could show the pages in a frame. They contain no real data or account to abuse.

## Accepted limits

- Someone who obtains the `velora_app` connection string can set the session context themselves and read every workspace. The string must stay a Worker secret. The data is synthetic.
- Visitor addresses are used for rate limits as a keyed hash and kept for a short time.
- The policy allows inline style attributes set by scripts through the DOM, which React uses for calendar positions. Inline style attributes in HTML stay blocked.
- No independent security review or penetration test has been done. The design is not suitable for real patient data.
