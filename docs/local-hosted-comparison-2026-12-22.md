# Local snapshot and hosted comparison — 22 December 2026

## Scope and publication boundary

The owner requested a new branch containing the current code, comparison with the hosted app before pushing, and no collaborator additions or AI co-author attribution. This is a source snapshot, not production rollout approval. Do not merge or point Railway at this branch without a separate deployment review.

Snapshot base: `77aadf42060c5a30a6a13bc97f0374829c9feaec`, matching the existing remote `codex/impeccable-refinement` head at inspection. Remote main: `2d593450f0047f787fc0bbb88fb0b41639931116`. Main and this base diverge: main has two merge commits absent locally; this base has twelve commits absent from main. A comparison against main therefore includes earlier work, not just the pending signing/QR changes. This snapshot does not reconcile that history.

Main-only legacy source paths absent from this snapshot include `client/src/pages/PdfForms.tsx`, `PdfMetadata.tsx`, `SignPdf.tsx`, and their forms/metadata add-on helpers. The local/hosted UI uses Edit PDF/Sign PDF and Fill in forms instead. Reconcile any retained legacy routes before a future main merge; do not treat a large main diff as a signing-only release.

## Observed browser comparison

Opened `http://127.0.0.1:5173` and `https://fcpdfdock.site` in Brave. Used the hosted app's displayed public demo access; no real staff login, email send, private document upload or signing was performed.

| Surface | Hosted | Local snapshot |
| --- | --- | --- |
| Sign PDF | Existing local editor entry, Draw/Type/Photo description, signed-file check | Adds “I’m the only signer”, “Other people will sign”, request tracking and phone/email wording; retains upload and signed-file check |
| QR codes | Original local generator/image reader at `/qr-codes` | Centre at `/qr-codes`; original tool retained at `/qr-codes/static`; meeting and dynamic-link entries |
| Application shell | FC identity, dark green header, tool search, guides and document-tool navigation | Same identity and shell; QR label changes to QR Code Centre |
| Connectivity | Auth health returns HTTP 200 with `status: ok` | Frontend preview opened with backend stopped; offline indicator is expected in that preview |

Hosted public entry scripts before the branch push: `/ios-viewport.js`, `/assets/index-Deecx2Yo.js`, `/registerSW.js`. Root returned HTTP 200. These identify the observed build, not a proven deployment commit SHA. The hosted UI contains newer tools absent from main's tree; source branch selection must be checked in Railway before any future release.

## Pending functionality captured

1. Phone signature capture: five-minute QR/link pairing, separate phone-write/desktop-read access, explicit submission, one collection, preview/placement and expiry cleanup; only the signature transfers for this workflow. Existing Draw/Type/Photo/saved options remain.
2. Signing requests: self versus other signers, an editor-result invitation action, one PDF up to 15 MB/200 pages, up to ten sequential recipients, assigned signature/date fields and review before upload. Recipients use private invitations and mailbox codes without staff accounts. Includes review/consent, decline, cancellation, reminders, status tracking, final copies and JSON activity export.
3. Signing reliability/storage: server-applied fields, version/concurrency/idempotency checks, rotated/cropped pages, refusal of certificate-signed input, persistent notification retries, temporary capture cleanup, configurable retention/storage limits. Online signing defaults off. An activity record is not a certified identity check or trusted timestamp.
4. Resend transport: fixed HTTPS API endpoint, server-only key, optional test-recipient restriction, stable notification idempotency keys, timeout/error handling, neutral mail-acceptance wording and explicit diagnostic send. SMTP remains supported. No key or real environment file belongs in the commit.
5. QR Centre: static generation/reading preserved; departmental meeting creation and guest/staff registration; permanent registration QR links, configurable fields, windows/PIN, attendance corrections, scoped search and CSV/XLSX/PDF exports. Explicit department roles/provisioning, audit history and safe public forms.
6. Dynamic QR: immutable printed slug, approved destinations, editable target/history, disable/expiry/archive, daily aggregate visits and noncached redirects. Visits do not establish attendance or unique people.
7. Infrastructure: additive SQLite schema/migration CLI, signing maintenance, nginx/Vite API proxying, uncached public pages, PWA exclusions, Compose/environment examples and document-sized request tests. Existing auth routes remain and pass regression tests.
8. Shared/supporting changes: preview hook exposes the page actually rendered; auth return destination/staff-only options support inline flows; QR CSS/components reuse existing tokens; product/privacy/help/setup and rollout documentation updated.

The twelve earlier feature-branch commits additionally cover login/demo refinement; offline Word conversion; Office/page-number/repair tools and mobile UX; editor-based signing; further PDF tools; Read PDF/guides; Railway build fixes; form filling/blank-page removal; update notifications; Safari PDF text; iPhone/editor touch fixes; and remove-button/PWA naming fixes. Their presence in this snapshot is inherited history, not twelve new changes made for this push.

## Verification on this snapshot

- `npm run check`: passed.
- `npm test`: 86 passed. Initial sandbox IPC restriction was resolved by rerunning with local socket permission.
- `npm test --prefix services/auth`: 42 passed, including existing auth, QR, signing, mail diagnostics and Resend tests. Isolated databases and mocked email; no live messages.
- `npm run build`: passed. Existing vendor/WASM externalization and chunk-size warnings remain.
- `npm run test:deployment`: passed with isolated Docker containers; public routes/privacy headers, larger signing bodies, delayed auth recovery and converter restrictions validated.
- `git diff --check`: passed.
- Pending-file secret-pattern scan: 68 files checked; one match was the explicit fake test key in `resend-mailer.test.js`. No live credential identified. This is a bounded scan, not an absolute guarantee.
- Real `.env` files, generated builds, local databases and visual QA captures excluded from publication. Git author uses the existing local user identity; no co-author trailer added.

## Before any rollout

Preserve the working Railway branch/variables. Deploy and test the web/auth pair in a separate staging environment with a separate durable volume before production. Back up existing data before additive migrations, retain AUTH_SECRET, and use a single auth process per SQLite volume. Confirm source branches and legacy-route decisions, then configure the verified-domain sender/key securely. Resolve a narrowly authorized sender-login route while FC email is unavailable; the approved Gmail test inbox does not automatically grant a staff account. Verify real delivery and the full request journey, plus physical iPhone/Android signing, before declaring readiness. Domain verification alone is not delivery or end-to-end evidence.

## Pending file inventory before this report

`M` means modified tracked file; `??` means new file. The snapshot also includes this report.

```text
 M PRODUCT.md
 M README.md
 M client/src/App.tsx
 M client/src/components/FAQ.tsx
 M client/src/components/Hero.tsx
 M client/src/components/ToolsSection.tsx
 M client/src/components/editor/EditorWorkspace.tsx
 M client/src/components/editor/ResultSheet.tsx
 M client/src/components/editor/SignatureSheet.tsx
 M client/src/index.css
 M client/src/lib/guides.ts
 M client/src/lib/livePreview.ts
 M client/src/pages/Auth.tsx
 M client/src/pages/EditPdf.tsx
 M client/src/pages/QrTools.tsx
 M deploy/headoffice/.env.example
 M deploy/headoffice/docker-compose.yml
 M deploy/headoffice/nginx.conf.template
 M deploy/headoffice/security-headers.conf
 M docker/nginx.conf.template
 M package.json
 M scripts/test-deployment.mjs
 M services/auth/.env.example
 M services/auth/package-lock.json
 M services/auth/package.json
 M services/auth/src/admin.js
 M services/auth/src/app.js
 M services/auth/src/config.js
 M services/auth/src/db.js
 M services/auth/src/mailer.js
 M services/auth/src/server.js
 M vite.config.ts
?? client/src/components/CentreShared.tsx
?? client/src/components/RequestSignatures.tsx
?? client/src/components/SigningDocument.tsx
?? client/src/components/editor/PhoneCapture.tsx
?? client/src/lib/centre.ts
?? client/src/lib/centreExports.ts
?? client/src/lib/signing.ts
?? client/src/pages/DynamicQr.tsx
?? client/src/pages/MeetingCentre.tsx
?? client/src/pages/MeetingRegistration.tsx
?? client/src/pages/PhoneSignature.tsx
?? client/src/pages/QrCentre.tsx
?? client/src/pages/ReceiveSignature.tsx
?? client/src/pages/SigningRequests.tsx
?? docs/qr-code-centre.md
?? docs/resend-test-sender.md
?? docs/signing-rollout-test.md
?? docs/signing-workflows.md
?? docs/surfaces/qr-centre.md
?? docs/surfaces/signing.md
?? scripts/check-signing-site.mjs
?? scripts/create-signing-test-pdf.mjs
?? services/auth/src/centre-db.js
?? services/auth/src/centre.js
?? services/auth/src/mail-check.js
?? services/auth/src/migrate.js
?? services/auth/src/resend-mailer.js
?? services/auth/src/signing-db.js
?? services/auth/src/signing-pdf.js
?? services/auth/src/signing.js
?? services/auth/test/centre.test.js
?? services/auth/test/mail-check.test.js
?? services/auth/test/resend-mailer.test.js
?? services/auth/test/signing-site.test.js
?? services/auth/test/signing.test.js
?? tests/qr-centre.test.ts
```
