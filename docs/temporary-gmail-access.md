# Temporary Gmail sign-in during the FC mail outage

The backend accepts an explicit list of temporary Gmail mailboxes in addition
to its existing FC staff-address policy. The list is empty by default. Approval
is exact: it does not include other Gmail accounts, dot variants or plus aliases.
The frontend accepts Gmail syntax but the backend alone decides eligibility;
the approved list is never embedded in the public browser bundle.

The owner approved `skinash41@gmail.com` for temporary access. On the auth service
running this branch, set:

```ini
TEMP_SIGNIN_EMAILS=skinash41@gmail.com
MAIL_MODE=resend
MAIL_FROM="PDFDock <signing@fcpdfdock.site>"
```

Store `RESEND_API_KEY` securely in that backend's Railway variables. Keep
`STAFF_EMAIL_DOMAIN=fc.gov.gh`, the existing `AUTH_SECRET`, and the existing
database path. A verified Resend domain authorizes outgoing mail; it does not
create an inbox for the sender address. Do not paste the key into chat or commit
real environment files. With `MAIL_TEST_RECIPIENT=skinash41@gmail.com`, Resend
sends remain restricted to that one inbox; other invitation recipients require
deliberately clearing the test restriction after successful delivery testing.

Deploy both frontend and auth to staging from the feature branch. In the sign-in
screen choose **Staff sign-in** if demo access is selected, enter the approved
Gmail address, and confirm the fresh emailed six-digit code. Codes still expire,
are single use and have attempt/resend limits. No fixed demo code grants this
account access. Only local synthetic/memory-mail tests have run until live
delivery is separately verified.

This creates a separate account keyed by Gmail, not an alias of an existing FC
account. It can send/manage its own signing requests when online signing is
enabled. It receives no automatic department or QR administration permissions.
FC-only rosters continue to apply to new FC staff sign-ins; the explicit Gmail
exception is separately authorized by this variable.

## Remove access when FC email returns

1. Download needed completed documents and activity records while Gmail access
   is still enabled. Existing requests remain owned by the Gmail account.
2. Clear `TEMP_SIGNIN_EMAILS` on auth and redeploy. New sign-ins, outstanding codes
   and existing Gmail sender sessions are refused by the next request. No user
   or document records are deleted, and no ownership transfer is automatic.
3. Sign in with the official FC email. Retain Resend as the outgoing provider if
   desired; sender transport and permitted sign-in addresses are independent.

Invitation recipients still use their private invitation and mailbox verification;
they do not need this staff-account exception. Removing temporary sender access
does not cancel their already-issued signing requests. Cancel requests explicitly
before disabling the sender if required.

## Verification

On 22 December 2026, the backend suite passed all 47 tests. The five added
scenarios cover exact configuration and alias rejection, approved/unapproved
mailboxes and blocked accounts, removal revoking pending codes and sessions,
expiry/attempt limits, and a verified Gmail sender creating its own request
without QR privileges. TypeScript and the production build also passed. A Brave
walkthrough of the updated sign-in form reached the code-entry step against an
isolated memory-mail service and database; no real email was sent. The disposable
auth service was then stopped. Activation and live mailbox delivery still require
the feature deployment and backend variables above.
