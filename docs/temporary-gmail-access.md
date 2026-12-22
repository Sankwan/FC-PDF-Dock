# Temporary Gmail sign-in during the FC mail outage

At the owner's request, all @gmail.com accounts can sign in when the backend's
`GMAIL_SIGNIN_ENABLED` switch is true. This replaces the earlier single-mailbox
exception. It is false by default. FC staff-address and optional roster policies
continue to apply to FC sign-ins; Gmail signup is separate from that roster.
Other external domains and lookalike domains are not accepted for sender accounts.

On the auth service running this branch, set:

```ini
GMAIL_SIGNIN_ENABLED=true
MAIL_MODE=resend
MAIL_FROM="PDFDock <signing@fcpdfdock.site>"
```

Store RESEND_API_KEY securely in that backend's Railway variables. Keep
STAFF_EMAIL_DOMAIN=fc.gov.gh, the existing AUTH_SECRET, and database path.
The verified Resend domain authorizes outgoing messages; it does not create an
inbox for the sender address. Do not paste keys into chat or commit environment
files. To deliver sign-in codes to all Gmail users, clear MAIL_TEST_RECIPIENT:
that separate Resend test restriction otherwise limits sends to one inbox.
First verify a labelled diagnostic to the approved test inbox before opening
multi-inbox delivery. Only that test inbox is currently approved for agent-sent
test mail; public signup does not authorize unsolicited messages.

Deploy frontend and auth to staging from the feature branch. On the sign-in
screen choose Staff sign-in if demo access is selected, enter a Gmail address,
and confirm the fresh six-digit code sent to that same mailbox. Codes expire,
are single use and retain existing resend/attempt/rate limits. The switch does
not enable fixed demo codes in production. Entering another person's address
does not grant access without the code delivered to that mailbox.

Gmail accounts can send/manage their own signing requests when online signing is
enabled. No department, organizer or QR administration role is granted. Mailbox
verification establishes mailbox access, not FC employment. Gmail identity is
not accepted for staff-only meeting registration or verified FC staff attendance.
It is a separate account, not an alias of an existing FC account. Document ownership
and department membership do not move automatically. Monitor usage, provider
quota and existing request/storage limits when enabling public sender signup.

## Remove access when FC email returns

1. Download needed completed documents and activity records while Gmail access
   is enabled. Existing requests remain owned by their Gmail accounts.
2. Set GMAIL_SIGNIN_ENABLED=false and redeploy auth. New Gmail sign-ins,
   outstanding codes and existing sender sessions are refused by the next API
   request. Retained user rows cannot bypass the disabled switch. No user or
   document records are deleted.
3. Sign in with official FC email. Resend can remain the outgoing provider;
   sender transport and permitted sign-in domains are independent.

Invitation recipients still use their private invitation and mailbox verification
without staff accounts. Disabling Gmail sender sign-in does not cancel already
issued recipient invitations; cancel requests explicitly first if needed.

The obsolete TEMP_SIGNIN_EMAILS variable has no effect in this version and
should be removed. No Gmail account list is embedded in the frontend bundle.

## Verification scope

Automated tests use isolated databases and mocked email to check independent
Gmail signup, exact domain rejection, FC roster enforcement, blocked accounts,
code expiry/attempt limits, switch-off revocation and own-request creation without
department privileges. Live inbox delivery and physical phones require separate
acceptance tests; a passing automated suite does not establish either result.

Latest verification on 22 December 2026: all 48 backend tests, TypeScript,
production build and Compose configuration validation passed. The updated Gmail
sign-in wording was inspected in Brave. No live email was sent by these checks.
