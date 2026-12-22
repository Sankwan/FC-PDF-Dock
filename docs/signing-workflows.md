# Signing workflows: analysis and implementation

## Product decision

Keep “I'm the only signer” local. Add “Other people will sign” as an explicit server-backed workflow, including a path from the editor's signed result. Upload occurs only after the sender previews recipients/fields and presses Send. A previously signed PDF is supported as the starting document; its earlier signature appearance is retained, but this service does not authenticate that earlier act.

Phone capture improves initial handwriting input, but switching devices costs time. Preserve Draw, Type, Photo and saved signatures. Pairing lasts five minutes, transfers only a PNG, requires explicit submission on the phone and preview/placement on the computer. No app installation, SMS provider or second staff login. Separate write and read capabilities prevent the phone link from reading back a signature. A used/closed pairing is invalidated.

## Research and critical boundaries

Docusign's signer guide separates self-signing from sending requests: https://www.docusign.com/products/electronic-signature/signers . Its signing guide describes email return and routing: https://www.docusign.com/learn/sign-document . Sequential routing, declined/voided/completed states and recipient-assigned fields are core workflow requirements, not just email composition. Email accepted by SMTP is not proof of inbox delivery or a human opening it. Previewing an invitation never signs or consumes it; corporate email scanners must not complete actions.

This implementation provides visible electronic signatures with mailbox verification and an activity record. It is not a Docusign integration, qualified signature provider, identity-document check, trusted timestamp authority or certificate-based PAdES service. The activity record is a server record, not an independently certified proof. Do not market legal equivalence or universal acceptance. Certificate-signed input PDFs need a separate preservation workflow; modifying them may invalidate earlier certificates.

## Data and access

Authenticated staff send requests. Recipients need no staff account and can use external mailboxes. A private invitation plus a fresh six-digit mailbox code grants a short-lived recipient session. Verification proves mailbox access, not a person's legal identity. Recipients can review the current PDF and their fields, adopt a signature, explicitly agree to apply it, and finish or decline. Signing uses server-assigned fields when present. Recipients without assigned fields choose their own positions, which the server validates and records before applying the signature. Sequential routing serializes document versions. Submissions use optimistic version checking and a database transaction so concurrent requests cannot overwrite each other.

Documents, recipients, field assignments, timestamps, statuses and notification jobs live in the existing durable SQLite volume. Signature capture is temporary; completed signature images are embedded in the PDF, not retained as a reusable signature library. Invitation secrets stay in URL fragments and authorization headers, never query strings. Public screens and APIs use no-store and no-referrer; PWA caching excludes signing APIs. Creation, code sending, pairing and reminders are limited. Sender ownership is checked on every management endpoint.

Terminal/expired requests are automatically removed after configurable retention (30 days by default). Expiry blocks further signing, while completed recipient access remains possible until retention deletion. Backups require their own retention policy. No IP addresses or device fingerprints enter the activity record. Protect the database volume and backups; TLS is required in production. This implementation does not encrypt the SQLite database itself.

## Reliability and scope

Durable notification jobs retry transient failures with backoff across process restarts. Status says queued / mail service accepted / retrying rather than delivered. A reminder is explicit and rate limited. Cancellation and decline stop later signing. Completion notifications let each verified recipient retrieve the final PDF. SMTP outages must not discard a signature already committed. Expiring invitations and unavailable services show recovery actions rather than a success screen.

Request creation uses a client request identifier with content checking to make retries idempotent. Signature writes recheck status and version after PDF processing. Outbound email runs independently of HTTP responses, and a restart can retry an SMTP-accepted message if the acknowledgement was not committed; duplicate email is possible while duplicate signing is prevented.

Initial scope: one PDF per request, up to ten sequential recipients, optional signature fields and recipient-chosen positions, with signature images only on the PDF, review/consent, decline, sender cancellation, resend, activity export and final PDF download. Parallel routing, templates, arbitrary form fields, bulk sending, SMS, provider delivery webhooks and certified digital signatures are future work. Limits and retention are operator configuration; no production availability is implied by local implementation.

## Validation and rollout

Automated checks cover authorization, wrong/expired codes, sequential access, assigned fields and rotated page coordinates, stale/duplicate submissions, concurrent actions, cancellation, notification failure/retry, retention and pairing expiration/consumption. Run existing frontend/backend suites and a production build. Visually inspect desktop/mobile states. Before production enablement, configure a publicly reachable HTTPS origin, SMTP, persistent storage/backups and retention; test real external mailbox delivery and physical iOS/Android capture. Local tests cannot establish organizational policy, legal acceptance, inbox placement or physical-device ergonomics.

## Local verification evidence (22 December 2026)

- `npm run check`: passed.
- `npm test`: 86 existing frontend/library tests passed.
- `npm test --prefix services/auth`: 29 auth/QR/signing integration tests passed, including eleven new signing scenarios.
- `npm run build`: passed; existing vendor/WASM chunk warnings remain.
- Native Brave browser walkthrough: staff login against a disposable console-mail service; upload the synthetic one-page PDF explicitly labelled “TEST ONLY - no agreement or legal effect”; recipient/field review and send; verify recipient mailbox using the console code; review at desktop and 390×844 responsive sizes; generate phone QR, open copied pairing link in a second tab, submit a disposable test mark, receive and preview it, finish signing, and refresh the sender screen to see Completed and version 2. No real emails sent. This validates browser-to-browser transfer, not physical camera scanning or touch ergonomics.

Use a single Node service instance per SQLite volume. Requests are logically deleted; SQLite freelists, WAL, snapshots and backups require storage-level protection/retention. Local console/memory email is development/test-only and must not be described as evidence of SMTP delivery. Automated tests use ephemeral HTTP servers and an injected clock; they do not establish real-world signing comfort, accessibility with every assistive device, external delivery or legal acceptance.

`npm run test:deployment` passed after Docker was started. Disposable containers verified public signing routes, no-store/no-referrer headers, document-sized API bodies, unchanged proxy paths/methods, recovery after delayed backend startup, and nginx configuration validity. The test containers and isolated network were cleaned up. This validates local proxy behaviour; live email delivery and physical-phone testing remain staging checks.

## Live rollout preparation

The [live email and physical-phone test procedure](signing-rollout-test.md) contains the staged mail checks, test fixture, notification journey and device matrix. `npm run check:mail --prefix services/auth` verifies SMTP without sending; `--send-test --to` explicitly sends one diagnostic. `npm run check:signing-site -- --url https://STAGING-HOST` checks public routes, privacy headers and capabilities without signing or uploading. Live email and physical device results remain NOT RUN until a provider, approved test inboxes, staging origin and phones are supplied.


The dedicated test sender now supports `MAIL_MODE=resend` over HTTPS as well as SMTP. The user chose single-inbox testing. Account/key setup and the sandbox recipient boundary are documented in [Resend test sender](resend-test-sender.md). The local ignored environment is prepared with a blank key; no live provider send or deployment has occurred. SMTP-specific acceptance wording in the signing interface was changed to transport-neutral wording.

## Optional placement and signature-only PDFs

Senders can proceed directly from recipients to Review & send without assigning
fields. Some recipients may have assigned fields while others choose their own
positions. Each unassigned recipient reviews the current PDF, creates a signature,
places at least one position and explicitly confirms. They can drag signatures,
resize them with the small round corner handle, and remove their added positions
before finishing. Recipients with suggested positions can move and resize their
own boxes on their assigned pages. Numeric placement inputs are removed. Other
recipients' positions cannot be changed. The server validates ownership, page bounds, dimensions, overlap and the
100-field limit, persists chosen positions with the signed revision, and preserves
sequential routing and duplicate/concurrent-submission protection. No schema
migration is required. Existing requests retain their assignments.

Only the signature image is added to the PDF, centered in each chosen box. No
signing date or timestamp is printed beneath it. Signing times remain in the
separate activity record. Dates already present in an input PDF are preserved;
this change does not remove content from previously signed documents. Deploy
frontend and auth together before testing new fieldless requests.

Validation: 51 backend tests and 88 frontend/library tests passed, along with
TypeScript, production build and Docker routing checks. The stamping regression
decodes saved PDF drawing streams across all four right-angle rotations and
checks that the signature image is present without added text operators. Local
Brave checks sent a synthetic PDF without fields, placed and previewed a test
mark as a recipient, and completed signing; recipient controls were inspected at
390 × 844. Console-only mail and an in-memory database were used. These checks
do not establish live inbox delivery or physical-phone behavior. Additional local
Brave checks moved and resized a suggested signature, confirmed that moving resets
consent, and completed signing. Dragging and resizing were also exercised with a
390 × 844 emulated viewport. The visible corner control is a fixed 12px round dot
with a larger transparent pointer target.
