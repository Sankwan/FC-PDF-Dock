# QR Code Centre

Mode: Operate. This extends FC PDFDock’s incumbent identity; it is not a redesign.
Implemented locally; no production deployment or migration is claimed.

## Visual authority and implementation

Preserve the existing FC logo assets, dark green application header, semantic
brand/foreground/border/background tokens, ToolHeader, Button, links, labels and
responsive container spacing. Keep unrelated document tools intact. The code
build path does not authorize a replacement visual world, new identity assets,
invented institutional claims or decorative motion.

Management pages reuse ToolHeader and existing Button variants. Centre form,
link and table classes extend the incumbent semantic tokens. Desktop meeting
details sit alongside the QR sharing card; on phones they stack, actions wrap
and tables scroll inside their containers. Public registration uses the FC logo
in a compact header and a single labelled form with submission confirmation.

The incumbent runtime typography is the system sans stack in
`tailwind.config.ts`, applied by `client/src/index.css`; retain it. The earlier
Public Sans direction does not match that source. QR PDF canvas helpers name
Public Sans with a sans-serif fallback, which does not establish a loaded web
font. This observation does not authorize typography changes elsewhere.

Centre inputs and navigation links have a 44px minimum height and use the
existing focus-ring token. Shared Button defaults remain 40px; do not claim that
all actions meet a 44px target. Visible labels, required flags, loading/status
messages and alert feedback remain part of the workflow. This brief is not a
complete accessibility certification.

## Routes and task hierarchy

- `/qr-codes`: static generation, meeting registration, dynamic codes and image reading.
- `/qr-codes/static`: existing local static generator and image reader.
- `/meetings`, `/meetings/create`, `/meetings/:id`: departmental management,
  configurable forms, permanent registration links and QR sharing.
- `/register/:token`: public meeting context and form; staff-only meetings use
  the existing email-code sign-in flow before submission.
- `/qr-codes/dynamic`: reusable links, approved destination edits, state/expiry,
  destination history and aggregate daily visits.

Meeting details expose department, Africa/Accra time, venue, registration state,
management actions and the permanent QR link before the participant table.
Sharing supports a readable link, copy/share, PNG/SVG and an FC-branded PDF QR
card. Registration reports support search/status filters and CSV/XLSX/PDF export.
The mobile form prioritizes meeting context, configured fields, a data-use notice
and confirmation; closed and not-yet-open states explain availability.

## Capability and privacy boundaries

Static generation and image decoding stay on-device. Meetings, participant
responses, dynamic destinations, change/audit history and aggregate visits use
the central staff service and require connectivity. Management access is scoped
to explicitly granted department permissions; public tokens grant form access,
never participant listing or exports. Demo management screens explain access
requirements without fabricated data or enabled management writes.

Keep visits, registrations and verified check-ins distinct. Visits may include
repeats, bots or previews and never establish attendance or unique people.
Daily metrics retain aggregate date/object/count without visitor IP, device,
user-agent or fingerprint. Staff check-in verifies an authenticated account;
guest retry protection is limited to a browser session. Names, self-reported
staff IDs and venue PINs do not establish unique identity or physical presence.
Attendance corrections require a reason and preserve audit history.

The form explains the organizing department’s collection purpose, authorized
access/export and configured privacy contact/retention notice. Contact fields
are optional. Default retention performs no automatic deletion; a timed policy
requires institutional approval and a scheduled operations command. No compliance,
deployment or automatic account-deletion claim is made. Dynamic destinations
remain subject to approved-host/internal-route policy; editing a destination
preserves the printed link.

## Evidence and review limits

Reviewed the QR Centre, meeting, public registration, dynamic-code and shared
component sources against `client/src/index.css`, `tailwind.config.ts`,
ToolHeader and the shared Button. Supplied local screenshots
`.impeccable/review/desktop.jpg`, `mobile.jpg` and `registration-mobile.jpg` show
the FC shell, stacked phone layout, separate visit/registration counts and the
registration data-use notice. Fixtures and local records are not rollout
evidence or physical-phone testing.

Review targets are 1440px desktop, 390px mobile and the app’s native 760px view.
The supplied snapshots cover desktop/mobile meeting details and mobile
registration; they do not by themselves verify every route, keyboard sequence,
dark theme or 760px state. Implementation/operations details and remaining
rollout checks live in `docs/qr-code-centre.md`.

No `DESIGN.md` or `.impeccable/design.json` exists in the inspected checkout.
This ordinary extension leaves that condition and unrelated design-document
inconsistencies untouched; it does not create a new global design contract.
