# Live email and physical phone acceptance test

## Current status

Update, 22 December 2026: the owner reports `fcpdfdock.site` verified in Resend.
The hosted app and auth health are reachable, but the signing build has not been
deployed there. Temporary Gmail sign-in is now implemented on the feature branch;
see [activation and removal](temporary-gmail-access.md). The earlier preparation
notes below are historical. Domain verification does not establish live email
delivery, and neither physical-phone acceptance result is marked passed.

Preparation is complete; live validation is **not run**. The user selected Gmail-only testing with a dedicated sender. A local Resend test configuration is prepared, but its API key is missing and no staging HTTPS origin has been confirmed. See [Resend account setup](resend-test-sender.md). Android platform tools are installed; `adb devices -l` returned an empty list on 22 December 2026. USB inventory showed no attached iPhone. Responsive desktop captures and automated tests are not physical-device evidence.

A phone does not need USB debugging to test the feature: scan the desktop QR with its camera and open the staging site in its browser. USB inspection is optional for troubleshooting. A staging site reachable over mobile data lets us check the actual cross-network workflow without exposing a laptop development server.

## Inputs to establish before running

- A named staging HTTPS origin, with the matching frontend and staff-service build, `SIGNING_ENABLED=true`, durable SQLite storage and a verified staff sender account.
- The email provider, its authorized `MAIL_FROM`, SMTP host/port and credentials. Store secrets in the service environment or untracked `services/auth/.env`, never in a chat or command arguments.
- Explicitly approved test inboxes for the sender and each recipient. Use distinct addresses for a two-recipient test. Do not send to guessed addresses or real document counterparties.
- Physical iPhone/Safari and Android/Chrome, with model, OS and browser version recorded. Record any platform that is unavailable as NOT RUN, rather than replacing it with an emulator result.

## Read-only connection and site checks

Run in the same network/environment as the deployed staff service, because outbound SMTP availability can differ from the laptop:

```sh
# At the repository root; --prefix makes npm load the service's .env.
npm run check:mail --prefix services/auth

# Does not authenticate, upload files, create requests or send messages.
npm run check:signing-site -- --url https://YOUR-STAGING-HOST

# Creates a disposable two-page portrait/rotated-landscape PDF and prints its path.
npm run fixture:signing
```

In SMTP mode the check verifies connection/TLS/authentication and closes the connection. In Resend mode the default check validates local configuration only, without a network request or key-validity claim. It sends nothing by default. It rejects console/memory mode and redacts raw SMTP errors. It does not establish sender authorization or delivery. Nodemailer documents these boundaries: [SMTP verification](https://nodemailer.com/smtp).

The site check requires public recipient/phone routes, no-store/no-referrer headers and an enabled JSON signing API. It fails on login redirects, static HTML masquerading as an API, and localhost URLs. A pass shows reachability from the machine running the check, not from either phone.

## Live transport test

Once a recipient has been explicitly selected, send exactly one diagnostic message:

```sh
npm run check:mail --prefix services/auth -- --send-test --to APPROVED-TEST-INBOX
```

Record the printed test reference, time submitted, arrival time and Inbox versus Spam/Junk. In the inbox, inspect the original message's authentication results for SPF, DKIM and DMARC. Record the results and alignment with the visible From domain; do not paste complete private mail headers or credentials into the test report. A provider accepting SMTP is only the first stage. Sender/domain authentication must be configured with the chosen provider; do not guess DNS records or disable TLS to force a pass.

If delivery fails, distinguish DNS/connection/authentication refusal, sender/recipient refusal, provider queue/bounce, and spam placement. Check the provider's restricted delivery logs against the test reference. Connecting a personal email plugin does not by itself configure PDFDock's outbound SMTP or validate the deployed server's mail path.

## Full email signing journey

Use the disposable PDF labelled TEST ONLY and invented marks, not official documents or genuine signatures. Run against staging. Each human action should be performed deliberately; opening an email link must never apply a signature.

1. Sign in as the authorized staff sender. Confirm the sign-in code email arrives.
2. Select Other people will sign. Add the two approved recipients in order. Assign each a field on both pages, including the rotated page. Review and send once.
3. Confirm only the first recipient gets an invitation. Check its sender identity, title, private link and text in the actual email client. Mail security link previews must not sign the document or consume the invitation.
4. On the first recipient's physical phone, open the invitation. Request a verification code; confirm it arrives at the intended inbox. Verify, review both pages, adopt a disposable signature and finish.
5. Confirm the first recipient cannot alter the document again. The second recipient should now receive their invitation. Verify and finish as that recipient.
6. Confirm completion notifications arrive for the sender and both recipients. Download the completed PDF from the phone and desktop. Open it in a separate PDF viewer; confirm both marks and dates are correctly positioned on both portrait and rotated pages.
7. Use separate disposable requests to test reminder, decline and sender cancellation notifications. Confirm closed requests cannot accept further signatures.
8. Record each notification's submission/arrival times and inbox placement separately. If any address or provider could not be tested, leave that entry NOT RUN.

## Physical phone capture matrix

Repeat on a real iPhone in Safari and a real Android phone in Chrome. Test a compatible stylus only if one is available; finger input is required. Browser emulation is supplementary evidence.

| Case | Expected result | iPhone Safari | Android Chrome |
| --- | --- | --- | --- |
| Scan desktop QR using phone camera | Correct HTTPS phone canvas opens; no staff login or app installation | NOT RUN | NOT RUN |
| Draw slow and fast strokes with finger | Ink follows input; page does not scroll inside the pad | NOT RUN | NOT RUN |
| Undo and Clear | Correct strokes removed; empty signature cannot be submitted | NOT RUN | NOT RUN |
| Rotate portrait/landscape mid-drawing | Strokes survive; controls remain reachable; submitted appearance matches preview | NOT RUN | NOT RUN |
| Send once, return to desktop | One received preview; no PDF is silently signed | NOT RUN | NOT RUN |
| Accept and place capture | Signature positioned and resized normally; final PDF opens correctly | NOT RUN | NOT RUN |
| Close desktop pairing before submission | Phone cannot submit into the closed session | NOT RUN | NOT RUN |
| Let five-minute pairing expire | Expiry is explained; new QR creates a usable session | NOT RUN | NOT RUN |
| Refresh/reopen consumed phone link | No signature disclosure or second transfer | NOT RUN | NOT RUN |
| Switch apps / lock phone briefly | Recoverable result or clear expiry; no duplicate transfer | NOT RUN | NOT RUN |
| Interrupt network before Send | Clear error; retry succeeds if pairing is still valid | NOT RUN | NOT RUN |
| Desktop Wi-Fi, phone mobile data | Pairing and completion work across networks | NOT RUN | NOT RUN |
| Receive email link from actual phone mail app | Verification and both PDF pages work in browser | NOT RUN | NOT RUN |
| Download completed PDF | File saves and opens through Files/Downloads or PDF viewer | NOT RUN | NOT RUN |
| Text enlargement and screen reader | Controls labelled, errors announced, no clipped required action | NOT RUN | NOT RUN |

For a comfort check, have the tester create a test mark using mouse, touchpad and phone in varied order. Record total time including unlocking/scanning, retries and a 1–5 comfort rating. Treat this as qualitative feedback from the tested people and devices; do not claim a population-wide speed improvement.

## Troubleshooting physical devices

Android USB inspection is optional. If used, the device owner must enable debugging and accept the authorization prompt themselves, and should disable it when finished. [Chrome's official remote-device guide](https://developer.chrome.com/docs/devtools/remote-debugging/) describes setup and troubleshooting. On iPhone, Safari's inspection tooling is optional; [Apple's guide](https://developer.apple.com/documentation/safari-developer-tools/inspecting-ios) describes that path. Neither is required to test camera QR entry, finger input or downloading.

Do not bypass HTTPS warnings or weaken security settings to make staging work. Fix the certificate/origin. Avoid posting PDFs, signatures, invitation fragments, verification codes or SMTP credentials in logs and screenshots. Capture only synthetic test data.

## Evidence record

For each run record: date/time, commit/build identifier, staging origin, mail provider, device model, OS/browser version, Wi-Fi/mobile-data context, case ID, pass/fail/not-run, a short observed result and a sanitized screenshot reference if needed. Keep actual private invitation links and verification codes out of the report.

Current result: preparation only. The earlier automated and desktop browser checks remain documented in [signing-workflows.md](signing-workflows.md). Mark live delivery and each physical platform complete only after observed results are recorded. Staging acceptance does not turn on production signing automatically.

## Preparation results — 22 December 2026

- Added and exercised `check:mail`, `check:signing-site` and `fixture:signing` commands. Eight new diagnostic tests passed; all 37 backend tests passed after the mailer change.
- SMTP preflight stopped before connecting because `SMTP_HOST` is unset. No live email was sent.
- The existing Railway URL documented in the repository, `https://fcpdfdock.up.railway.app`, was checked read-only as a candidate target. Both public paths returned HTML with `no-referrer`, but lacked `no-store`. `/api/signing/capabilities` did not return the required signing JSON, so enablement and retention could not be verified. This target failed readiness. No deployment or service setting was changed.
- No physical Android device appeared in ADB discovery. USB inventory showed no attached iPhone. Phones may still participate without a cable through a reachable HTTPS staging address.
- Waiting for the chosen email provider, approved test recipient addresses, confirmation of the staging origin, and available physical phone platforms. A Railway connection was suggested to inspect and prepare the remote setup; it has not been connected in this session.


The later dedicated-sender decision uses Resend's test domain, restricted to the approved account Gmail. A local `.env` is prepared with the key left blank. The provider account/key and first live send are pending; multi-inbox sending still requires a verified domain. No phone acceptance row has been changed to pass.

## Custom-domain checkpoint — 22 December 2026

The user purchased `fcpdfdock.site`, added it to Resend, and attached it to the existing Railway web service at target port 8080. Their Railway screenshots show a green custom-domain status and populated Resend DNS records; they do not establish Resend dashboard verification or email delivery. Read-only live checks confirmed HTTPS homepage status 200, while `/api/auth/health` returned 502. Signing readiness still fails: public signing paths return HTML without no-store, and the signing capabilities endpoint does not provide the required JSON. The domain is reachable, but the backend deployment/upstream and current signing build remain unresolved. No remote settings, DNS records or emails were changed by this check.
