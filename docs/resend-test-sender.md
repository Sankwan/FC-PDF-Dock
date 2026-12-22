# Dedicated test sender: Resend HTTPS

## Decision and status

Use Resend's HTTPS email API with `MAIL_MODE=resend`. Railway blocks SMTP on Free, Trial and Hobby plans; its official networking guide recommends HTTPS transactional providers: https://docs.railway.com/networking/outbound-networking . Existing SMTP support remains available for environments that allow it.

The user selected Gmail-only testing. The default sender is `PDFDock Test <onboarding@resend.dev>`. Resend permits this test domain to send only to the email address used for the Resend account: https://resend.com/docs/knowledge-base/403-error-resend-dev-domain . The approved test Gmail is stored only in the ignored local service environment, not as an application-wide default. This is a provider test identity, not an independently owned PDFDock mailbox or a verified organizational sender.

Implementation is prepared; **no Resend account or API key has been created by the agent, no live email has been sent, and this configuration has not been deployed**.

## Account step

1. Create an account at https://resend.com using the approved test Gmail address. Complete the provider's email verification and account terms personally.
2. Under API Keys, create a key named `PDFDock test` with **Sending access**. Keep the key private. No full-account key is needed for this integration. See https://resend.com/docs/dashboard/api-keys/introduction .
3. Open `services/auth/.env` locally and paste the key after `RESEND_API_KEY=`. This file is ignored by Git and has owner-only file permissions. Do not paste the key into chat, source code, a VITE_ variable or a screenshot.

The prepared file uses:

```ini
MAIL_MODE=resend
MAIL_FROM="PDFDock Test <onboarding@resend.dev>"
RESEND_API_KEY=
MAIL_TEST_RECIPIENT=YOUR-APPROVED-RESEND-ACCOUNT-EMAIL
```

The actual local file already contains the approved test recipient. The only missing sender setting is the key. Existing staff authentication and staging deployment settings are separate; this file does not enable production signing or bypass staff sign-in.

## Test

```sh
# Checks local configuration only for Resend. No network call or email send.
npm run check:mail --prefix services/auth

# After account setup and authorization of the recipient, sends one diagnostic.
npm run check:mail --prefix services/auth -- --send-test --to YOUR-APPROVED-ACCOUNT-EMAIL
```

A sending-only key has no general-purpose verification endpoint used by this implementation. A configuration-only pass does **not** establish key validity. The first real diagnostic send establishes provider acceptance. Check Inbox/Spam and the provider dashboard to establish actual delivery; neither an accepted API response nor a simulated test proves inbox placement.

Each queued signing notification uses a stable provider idempotency key. Resend documents bounded idempotency support; do not claim permanent exactly-once email delivery. Provider rejections, limits and connection failures remain durable retry jobs in the signing service. No provider raw errors, key values or private message bodies are printed by the Resend transport.

## Moving beyond a single inbox

Verify a domain you control before sending to other people, use an address on that domain, and clear `MAIL_TEST_RECIPIENT` only for the approved rollout. This setting rejects other recipient addresses; it never redirects their verification codes or private invitations to the test inbox. A single-inbox sandbox does not validate the full two-recipient live journey.

If FC mailboxes are down, changing the outgoing provider does not make those inboxes readable. Existing staff email-code authentication still needs a working staff mailbox. The first diagnostic send goes directly to the approved Gmail without staff sign-in; any subsequent staging sign-in arrangement must be deliberate and must preserve production access restrictions.

For Railway, set the same mail variables in the staff service's **server environment**, never the frontend build variables. Rebuild/deploy the current staff service and frontend, then repeat the public-origin and physical-phone acceptance tests. The current public site has not yet passed that readiness check.


## Local validation

All 42 backend tests passed after adding the Resend transport, including no-send configuration checks, recipient restrictions, idempotency headers, sanitized provider/network failures and preserved SMTP behaviour. TypeScript and production build passed. The local preflight currently stops with a missing-key message before making any API call. These are implementation checks, not live delivery evidence.
