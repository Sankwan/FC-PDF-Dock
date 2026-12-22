# QR Code Centre — implementation and operations

Implemented locally on 9 December 2026. No production deployment or production
migration was performed. Existing local document processing remains unchanged.

## Architecture and inspection findings

The existing app is React 18, TypeScript, Vite 5, wouter and Tailwind with Radix/
local UI components. QR generation/decoding uses `qrcode` and `jsqr`. Its staff
service uses Node's built-in HTTP server, `node:sqlite`, nodemailer and HttpOnly
SameSite=Strict sessions. There was no department directory, role model or
server-backed QR storage. This implementation extends that service and its
SQLite database, rather than adding a second backend, credential store or ORM.

The Railway web image is nginx; auth must be a separate private service. The
head-office Compose setup already mounts `auth-data:/app/data`. On Railway,
mount a durable volume at `/app/data` on auth and set
`DB_FILE=/app/data/auth.sqlite`. A web-only/demo deployment cannot persist QR
Centre records. Use one auth replica with this SQLite volume; horizontal replicas
need shared relational storage and coordinated rate limiting, not separate files.

The live demo's sign-in, home, all public tool routes and guides were reviewed.
The static generator was exercised. Its lightweight FC styling and document
privacy boundary were retained; earlier brief advice about local tools is extended
with explicit central-storage notices for meetings and dynamic destinations.
Staff-only production functionality was not inspected using real staff records.

## Routes and source map

- `/qr-codes`: four-module centre; `/qr-codes/static`: original generator/reader.
- `/meetings`, `/meetings/create`, `/meetings/:id`: departmental management.
- `/register/:token`: public, FC-branded registration; independent of the staff
  route gate. Staff-only meetings use the existing email-code sign-in inline.
- `/qr-codes/dynamic`: persistent code management/history/daily visit totals.
- `/q/:slug`: backend temporary 302 resolver; `Cache-Control: no-store`.
- `/api/centre/access`, `/api/centre/meetings`, `/api/centre/qr-codes`: management.
- `/api/centre/public/meetings/:token`, `/registrations`, `/visit`: safe metadata,
  validated submissions and best-effort aggregate visits. No participant listing.

`services/auth/src/centre-db.js` defines additive migration version 1.
`centre.js` implements validation, department authorization, transactions, public
routes, scoped queries, corrections, history and metrics. `app.js` passes existing
session/JSON/origin helpers to it. `admin.js` provisions permissions and retention.
`config.js` reads server-only policy settings. Existing user credentials and auth
response shape are unchanged.

Frontend files: `pages/QrCentre.tsx`, `MeetingCentre.tsx`,
`MeetingRegistration.tsx`, `DynamicQr.tsx`, `components/CentreShared.tsx`,
`lib/centre.ts`, `lib/centreExports.ts`. Routing, QR tools, guides, FAQ, tool search
labels and CSS extend incumbent components/tokens. nginx templates, Vite proxy and
PWA denylist route online features without caching their data. No new application
runtime dependency was added. Existing `qrcode`, `pdf-lib`, JSZip/XLSX helpers and
FC logos are reused. PDFs use the ordinary FC-branded report format, without
inventing division-specific official letterhead/contact details.

## Permissions and provisioning

No existing user receives management rights automatically. A staff member must
have completed normal email-code sign-in before a membership can be granted.
Run the existing CLI inside the auth service, with its normal DB_FILE configured:

```sh
npm run admin -- department wildlife "Wildlife Division"
npm run admin -- grant firstname.lastname@fc.gov.gh wildlife organizer
npm run admin -- revoke firstname.lastname@fc.gov.gh wildlife
```

Use actual approved departments and staff addresses, not the illustrative values
above. Roles:

| Role | Access |
| --- | --- |
| member | Staff participation; no management records, exports or analytics |
| organizer | Manage/read/export meetings and links in assigned departments |
| department_admin | Same operational QR scope, representing the departmental administrator |
| ict_admin | Explicit organization-wide QR scope; grant only by approved ICT process |

Membership changes are recorded with actor `admin-cli`. ICT-wide listings and cross-department object access are audited. All object reads,
mutations, registration lists, exports, histories and analytics require scope;
public tokens only grant form access. Sensitive changes, corrections, exports and
membership grants/revocations are audited. This is not a log of document-tool use.
Provisioning remains a trusted operations CLI, not a user self-service privilege
editor. Block departing users through the existing CLI to revoke their sessions.

## Meetings and identity

A meeting owns its immutable random 192-bit registration token. Metadata edits do
not change its URL. Configurable fields support short text, select, email and
telephone, required flags and ordering (1–15 fields, 500 characters per response).
Field schema, audience and recording mode lock after the first registration;
records preserve the submitted field schema as well. Name and department are
required by default. Staff ID can be enabled; it remains self-reported because no
HR directory exists. Contact fields are off by default. Only email-code-authenticated
staff identity is verified; name prefills are inferred from the existing account
email and remain editable.

All meeting and registration window times are epoch milliseconds; inputs, reports
and display use Africa/Accra (GMT). API checks status/open/close timestamps inside
the write transaction. Close/reopen and soft archive never recycle a token.
Archived records cannot be reactivated through the UI/API.

Staff registration uses authenticated email, a uniqueness index on
`(meeting_id, staff_email)` and a keyed deduplication value. Guests use a random
idempotency key retained in sessionStorage per meeting: refresh/retry/back cannot
create a second record with that key. This is browser-session retry protection,
not identity verification or cross-device guest deduplication. The form explains
this limitation. Public responses never disclose another participant's values.

Pre-registration records `registered`. Check-in records `verified` for a signed-in
staff account, `unverified` for guests. Guest check-in requires a venue PIN. A PIN
is an extra safeguard, not proof of location. Authorized organizers can correct
attendance status with a required reason; the audit stores actor/time/old/new
status rather than silently changing history. Scans/visits are never attendance.
PINs are keyed hashes, not plaintext; rotating AUTH_SECRET requires resetting any
existing venue PINs as well as signing users in again.

Dashboards poll every 15 seconds while visible and support manual refresh,
server-side search/filter/pagination, actual distinct registration totals,
verified statuses and breakdowns for department/region/district stable field keys.
Breakdowns show up to 50 groups. Exports fetch fresh authorized data and include
metadata, all configured responses, status and Africa/Accra timestamps. Filters
apply consistently to CSV, Excel and PDF; up to 10,000 matching rows per export.
Participant exports exclude public tokens, guest keys, staff authentication email
and internal registration IDs. Contact fields are exported only if the organizer
explicitly configured them. Do not enable fields without an approved purpose.

CSV values neutralize formula prefixes, including leading whitespace. XLSX uses
inert string cells for formula-like values. PDF reports are rendered on-device
with Unicode-capable app-font text images and tabular, paginated column groups;
use CSV/XLSX for selectable/editable participant values. Report PDFs are not
PDF/UA-tagged or searchable participant text. Print QR cards include FC identity,
meeting title/time/venue, readable URL and scan instructions.

## Dynamic destination policy and analytics

A code owns a unique immutable 192-bit slug. Resolution is a fresh 302, never 301;
GET counts a visit and HEAD does not. Destination changes create actor/time/old/new
history. Disabled, expired, archived and unknown codes return safe branded pages.
A failure to write optional visit metrics does not prevent a valid redirect.

Only HTTPS destinations on exact configured hosts are accepted (no substring or
wildcard host matching, credentials, custom ports, controls or unsafe schemes).
`PUBLIC_URL` and `QR_BASE_URL` hosts are approved; add external hosts only after
ICT review through `QR_ALLOWED_HOSTS`. Selected internal routes are allowlisted:
`/guides`, guide slugs, `/letterhead`, `/qr-codes`, `/#tools`, and permanent meeting
registration routes. Dynamic resolver/API destinations on this app are rejected.
Local plain HTTP is allowed only for approved internal routes on the configured
local origin. Destinations are never fetched by the backend for previews, so this
feature introduces no server-side URL fetching. Host policy is rechecked on every
resolution, so removing approval disables existing mappings to that host.

Daily aggregate counters retain date/object/count only: no visitor IP, device,
user-agent, geolocation or individual fingerprint. These are visits, not unique
people. Repeats, bots and previews can count. Meeting visits are best-effort POSTs
on registration page load (reloads may count). Totals are not a billing or physical
attendance source. The latest 90 recorded days are exposed in dynamic analytics;
all-time aggregate totals are retained until an approved policy changes them.

## Configuration and storage

See `services/auth/.env.example` and `deploy/headoffice/.env.example`:

| Setting | Purpose/default |
| --- | --- |
| `PUBLIC_URL` | Existing canonical app origin and email/sign-in origin |
| `DB_FILE` | Auth + Centre database, on a durable mounted volume |
| `QR_BASE_URL` | Printed-link origin; defaults to PUBLIC_URL |
| `QR_ALLOWED_HOSTS` | Exact approved external HTTPS hosts, comma separated |
| `QR_PRIVACY_CONTACT` | Existing ICT contact by default; replace if FC directs |
| `QR_RETENTION_DAYS` | 0: manual institutional retention, no automatic purge |
| `QR_RESOLVER_PER_MINUTE` | 600 per client network by default |
| `QR_SUBMISSIONS_PER_HOUR` | 1,200 public submissions per client network |

Change `QR_BASE_URL` only when its origin routes `/register/`, `/q/` and APIs to
this same service and TLS/session/origin settings are coherent. Keep old printed
hostnames routed to the same resolver or explicit equivalent legacy routes.
No automatic official-domain migration or DNS provisioning is performed.

Limits are in-memory per auth instance, use trusted nginx forwarding only, and
reset on process restart. Keep auth private; nginx replaces X-Forwarded-For with
the client address. Tune limits for shared venue Wi-Fi/NAT and spikes. Body size
is capped at 16 KiB. Do not log full request bodies or participant values.
QR API, redirect and registration access logs are disabled in the shipped nginx
locations to avoid storing capability URLs. Responses are no-store. PWA navigation
fallback excludes API/resolver/registration/meeting/dynamic management paths;
local static generation/reading keep their existing offline behavior.

`QR_RETENTION_DAYS` only advertises a timed policy if operations schedules the
matching prune command. After FC approves retention, arrange a protected scheduler:

```sh
npm run admin -- prune-centre
```

It deletes participant records for meetings ended more than that many days ago.
Do not run until the policy is approved and backups are verified. It is not run by
this implementation task. Audit records exclude submitted field values; retain/
purge those, aggregate counts and archived metadata under a separately approved
institutional policy. Default 0 performs no deletion. This is not a statutory
compliance claim. Account removal does not automatically erase attendance history.

## Migration, backup, staging and rollback

1. Back up the existing SQLite database consistently (SQLite backup API or
   `VACUUM INTO` to a protected backup destination; a bare copy of a live WAL DB is
   insufficient). Verify the backup can be opened and count existing users.
2. Create a private staging auth service with a separate durable volume/database
   and staging mail configuration. Never import production participant data into
   a public demo. Set PUBLIC_URL, approved destination hosts and secure settings.
3. Build web and auth from the same revision. Run `npm ci` in each package.
   Use Node >=22.13; the existing auth image is Node 24.
4. Against the backed-up **staging** DB, run `npm run migrate` in `services/auth`.
   Normal service startup also runs the same idempotent additive migration.
   Verify `centre_migrations` version 1 and existing auth users/sessions.
5. Configure web `AUTH_SERVICE_URL` to the auth service's private origin. Deploy
   both nginx routing changes with auth. Ensure the auth volume is mounted with
   the container node user's write permission. No DB writes belong on web's disk.
6. Create approved departments and grant selected organizers through the CLI.
   Test staff login, signed-out guest forms, staff-only forms, same-QR destination
   edits, CSV/XLSX/PDF exports and old document tools on staging. Restart auth and
   web; confirm persistence and no stale resolver caching.
7. Verify HTTPS, disabled-user behavior, PWA update, department isolation, venue
   network rate limits, backup restore and `/api/auth/health`. Production release
   requires the owner's explicit authorization; this task does not provide it.
8. Watch resolver latency/status, 4xx/5xx registration rates, optional metric-write
   failure messages, DB/WAL size, busy errors and volume capacity. Do not log tokens
   or attendee payloads to external monitoring. No capacity/load claim is made.

Rollback web+auth to the previous application revision together. Leave additive
Centre tables in place; the older auth code ignores them, so existing sign-in
continues and QR data can be recovered. New QR routes will be unavailable until
re-enabled. Do not drop tables or restore over a live database without an approved
data-recovery window. A full backup restore discards writes since backup and is
an explicitly authorized recovery operation, not a routine rollback step.

## Verification and remaining rollout checks

Automated commands from repository root:

```sh
npm run check
npm test
node --test services/auth/test/*.test.js
npm run build
```

No lint script exists. Current results: TypeScript passes; 86 frontend/library
regressions pass; 18 auth/Centre integration tests pass. Tests cover guest and
staff registration, concurrent duplicates, windows, PIN, validation/body limits, first-submission/schema-edit races,
demo denial, member and cross-department restrictions, corrections/audit, more
than 50 records/search/pagination, safe exports, saved-PNG round-trip, approved URL
parsing, unchanged slug/destination history, expiry/archive, failure-isolated
metrics, existing-schema upgrade and reopen persistence. Docker Compose config
validates with test environment values. After Docker Desktop was started, the
built Node 24 auth image passed all 18 backend tests. The Railway nginx template
passed syntax and proxied HTTP smoke tests using the production Vite build; the
head-office TLS nginx template passed syntax validation with isolated test
certificates. Public registration, staff scope, changed destinations/immutable
slugs, daily analytics and no-store 302s passed through the proxy. Meeting,
registration, session and changed destination survived forced auth-container
replacement on the isolated named volume. This checks the nginx runtime and
built auth image; the web Dockerfile's optional voice-model download step was
not rebuilt. Existing Vite/qpdf
externalization and large-chunk warnings remain; the build succeeds.

Manual local browser checks use an isolated test SQLite database, never live staff
records: normal email-code sign-in, meeting create/edit, permanent QR/PNG download,
registration/actual counts, CSV/Excel/PDF downloads, rendered PDF pages, dynamic
create/change/redirect, collection searches across 53 rows, original image-reader
round-trip, 1440px/760px/390px layouts and mobile submission failure feedback.

Remaining organizational/operational prerequisites: approved membership roster,
destination host list, retention/access policy, staging volume/SMTP/TLS setup,
production backup/restore and staging validation under its actual domain/TLS/SMTP settings. No physical phone camera
certification, spike/load benchmark, cross-device guest identity verification,
SMS/email registration notifications, scheduled destination switching, event
ticketing or individualized attendee QR codes is included. These are optional
extensions outside the MVP, not dummy buttons.
