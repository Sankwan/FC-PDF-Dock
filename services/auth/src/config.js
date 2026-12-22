// All settings come from environment variables (see ../.env.example).
import { parseTemporarySignInEmails } from "./staff.js";
const bool = (v, fallback) => (v === undefined || v === "" ? fallback : /^(1|true|yes)$/i.test(v));
const int = (v, fallback) => (v === undefined || v === "" ? fallback : Number.parseInt(v, 10));

export const config = {
  port: int(process.env.PORT, 8100),
  host: process.env.HOST || "0.0.0.0",

  // Public origin staff open in the browser, e.g. https://pdfdock.fc.gov.gh.
  // Used for the link in the sign-in email and to check the Origin header.
  publicUrl: (process.env.PUBLIC_URL || "http://localhost:5173").replace(/\/$/, ""),

  // Normal staff domain; exact temporary Gmail exceptions are configured below.
  emailDomain: (process.env.STAFF_EMAIL_DOMAIN || "fc.gov.gh").toLowerCase(),

  // Optional: a file listing the addresses allowed to sign in (one per
  // line, or a CSV whose first column is the email). Leave unset to allow
  // any correctly formatted @fc.gov.gh address.
  allowlistFile: process.env.STAFF_ALLOWLIST_FILE || "",

  // Explicit, temporary Gmail exceptions; empty restores FC-only access.
  temporarySignInEmails: parseTemporarySignInEmails(process.env.TEMP_SIGNIN_EMAILS),

  qrBaseUrl: (process.env.QR_BASE_URL || process.env.PUBLIC_URL || "http://localhost:5173").replace(/\/$/, ""),
  qrAllowedHosts: (process.env.QR_ALLOWED_HOSTS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean),
  qrPrivacyContact: process.env.QR_PRIVACY_CONTACT || "emmanuel.osiakwan@fc.gov.gh",
  qrRetentionDays: int(process.env.QR_RETENTION_DAYS, 0),
  qrResolverPerMinute: int(process.env.QR_RESOLVER_PER_MINUTE, 600),
  qrSubmissionsPerHour: int(process.env.QR_SUBMISSIONS_PER_HOUR, 1200),

  signingEnabled: bool(process.env.SIGNING_ENABLED, false),
  signingRetentionDays: int(process.env.SIGNING_RETENTION_DAYS, 30),
  signingStorageMB: int(process.env.SIGNING_STORAGE_MB, 1024),

  dbFile: process.env.DB_FILE || "./data/auth.sqlite",

  // Secret used to hash sign-in codes and session tokens. Required in
  // production; generate with `openssl rand -hex 32`.
  secret: process.env.AUTH_SECRET || "",

  codeTtlMinutes: int(process.env.CODE_TTL_MINUTES, 10),
  codeMaxAttempts: int(process.env.CODE_MAX_ATTEMPTS, 5),
  codeResendSeconds: int(process.env.CODE_RESEND_SECONDS, 60),
  codesPerEmailPerHour: int(process.env.CODES_PER_EMAIL_PER_HOUR, 5),
  requestsPerIpPerHour: int(process.env.REQUESTS_PER_IP_PER_HOUR, 60),
  sessionDays: int(process.env.SESSION_DAYS, 30),

  // false only for local http:// development; production is always HTTPS.
  cookieSecure: bool(process.env.COOKIE_SECURE, true),
  cookieName: "pdfdock_session",

  // Trust X-Forwarded-For from the nginx in front of this service (used
  // only, in memory, for rate limiting; never stored).
  trustProxy: bool(process.env.TRUST_PROXY, true),

  // Local demo login: this address always gets this 6-digit code, so it can
  // sign in without a mailbox. Ignored unless mail is printed to the console
  // (or kept in memory for tests) and NODE_ENV isn't production, so it can
  // never open a real deployment.
  demo:
    process.env.DEMO_EMAIL &&
    /^\d{6}$/.test(process.env.DEMO_CODE || "") &&
    ["console", "memory"].includes(process.env.MAIL_MODE || "smtp") &&
    process.env.NODE_ENV !== "production"
      ? { email: process.env.DEMO_EMAIL.trim().toLowerCase(), code: process.env.DEMO_CODE }
      : null,

  mail: {
    // "smtp" sends real email; "console" prints the code to the log (local
    // development only); "memory" keeps messages for the test suite.
    mode: process.env.MAIL_MODE || "smtp",
    resendApiKey: process.env.RESEND_API_KEY || "",
    testRecipient: (process.env.MAIL_TEST_RECIPIENT || "").trim().toLowerCase(),
    from: process.env.MAIL_FROM || "PDFDock <no-reply@fc.gov.gh>",
    smtp: {
      host: process.env.SMTP_HOST || "",
      port: int(process.env.SMTP_PORT, 587),
      secure: bool(process.env.SMTP_SECURE, false),
      user: process.env.SMTP_USER || "",
      pass: process.env.SMTP_PASS || "",
    },
  },
};

export const assertProductionConfig = () => {
  const problems = [];
  if (!config.secret || config.secret.length < 32) problems.push("AUTH_SECRET must be set (at least 32 characters).");
  if (config.mail.mode === "smtp" && !config.mail.smtp.host) problems.push("SMTP_HOST must be set when MAIL_MODE=smtp.");
  if (!["smtp", "resend", "console", "memory"].includes(config.mail.mode)) problems.push("MAIL_MODE must be smtp, resend, console or memory.");
  if (config.mail.mode === "resend" && !config.mail.resendApiKey) problems.push("RESEND_API_KEY must be set when MAIL_MODE=resend.");
  if (config.signingEnabled && !["smtp", "resend"].includes(config.mail.mode)) problems.push("Online signing requires MAIL_MODE=smtp or resend in production; console/memory mail is for local tests only.");
  if (config.signingEnabled && !config.publicUrl.startsWith("https://")) problems.push("PUBLIC_URL must use HTTPS for online signing.");
  if (![config.signingRetentionDays, config.signingStorageMB].every(n => Number.isInteger(n) && n >= 1)) problems.push("Signing retention and storage limits must be positive integers.");
  if (problems.length) {
    for (const p of problems) console.error(`[config] ${p}`);
    process.exit(1);
  }
};
