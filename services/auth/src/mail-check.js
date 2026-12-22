// Opt-in live SMTP diagnostic. Default behaviour verifies a connection only.
// No auth codes, invitation tokens, PDFs or credentials enter the test message.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { createMailer } from './mailer.js';

export const HELP = `Usage: npm run check:mail -- [--send-test --to person@example.com]

Without --send-test: SMTP: verify connection/TLS/authentication. Resend: check local configuration only. Send no email.
With --send-test: send exactly one clearly labelled diagnostic message to --to.
Reads the service's .env or injected environment variables. Never pass SMTP passwords
on the command line. SMTP acceptance does not confirm inbox delivery or SPF/DKIM/DMARC.
`;

export function parseMailCheckArgs(args) {
  const { values } = parseArgs({ args, options: { 'send-test': { type: 'boolean', default: false }, to: { type: 'string' }, help: { type: 'boolean', default: false } }, allowPositionals: false });
  if (values.help) return { help: true };
  if (values.to && !values['send-test']) throw new Error('--to requires --send-test. No email was sent.');
  if (values['send-test'] && (!values.to || values.to.length > 254 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/.test(values.to))) throw new Error('Provide exactly one test email address with --send-test --to.');
  return { sendTest: values['send-test'], to: values.to };
}

const SMTP_HINTS = {
  EAUTH: 'The email service refused authentication or the sender. Check its credentials, sender permissions and test-recipient restrictions.',
  ECONNECTION: 'The SMTP host could not be reached. Check SMTP_HOST and outbound SMTP access.',
  EDNS: 'The SMTP hostname could not be resolved. Check SMTP_HOST.',
  ETIMEDOUT: 'The SMTP connection timed out. Check the provider port and hosting network.',
  ETLS: 'SMTP TLS negotiation failed. Check the hostname, certificate and port settings.',
  EENVELOPE: 'The sender or recipient was refused by the mail server. Check the verified sender and recipient restrictions.',
  EMESSAGE: 'The email service refused the diagnostic message.',
  ERATELIMIT: 'The email service limit was reached. Wait before retrying.',
};
export function safeSmtpError(error) {
  // Raw SMTP errors may include account identifiers, server responses or credentials.
  const code = Object.hasOwn(SMTP_HINTS, error?.code) ? error.code : 'SMTP_ERROR';
  return `${code}: ${SMTP_HINTS[code] ?? 'The SMTP check failed. Inspect the mail provider’s restricted logs for details.'}`;
}

export async function runMailCheck({ mail, options, mailer = createMailer(mail), makeRunId = randomUUID }) {
  if (!['smtp', 'resend'].includes(mail.mode)) throw new Error('Set MAIL_MODE=smtp or resend for a live mail check. Console and memory email do not establish delivery.');
  if (mail.mode === 'resend' && !mail.resendApiKey) throw new Error('Set RESEND_API_KEY in the service environment first.');
  if (mail.mode === 'smtp' && (!mail.smtp?.host || !Number.isInteger(mail.smtp.port) || mail.smtp.port < 1 || mail.smtp.port > 65535)) throw new Error('Configure SMTP_HOST and a valid SMTP_PORT in the service environment first.');
  if (!mail.from || /[\r\n]/.test(mail.from)) throw new Error('Configure a valid MAIL_FROM address authorized by your provider.');
  if (mail.mode === 'smtp' && mail.smtp.user && !mail.smtp.pass) throw new Error('SMTP_USER is configured but SMTP_PASS is empty. Set the secret in the service environment.');
  if (mail.mode === 'smtp' && mail.smtp.secure && mail.smtp.port === 587) throw new Error('Port 587 uses STARTTLS: set SMTP_SECURE=false. For implicit TLS, use your provider’s documented port.');
  try {
    await mailer.verify();
    if (!options.sendTest) return { configurationChecked: true, connectionVerified: mail.mode === "smtp", messageSent: false, inboxConfirmed: false };
    // Validate here too: programmatic callers must not bypass CLI recipient limits.
    parseMailCheckArgs(['--send-test', '--to', options.to ?? '']);
    const runId = makeRunId();
    const info = await mailer.send({ to: options.to, subject: `[PDFDock TEST] Email delivery check ${runId}`, text: [
      'PDFDock email delivery test — no action or signature is required.', '',
      `Test reference: ${runId}`, '',
      'This diagnostic contains no documents, sign-in codes or private invitation links.',
      'If you are the designated tester, record whether this arrived in Inbox or Spam/Junk,',
      'the arrival time, and SPF/DKIM/DMARC results from the message’s original headers.',
      'SMTP acceptance alone does not prove that the message reached your inbox.',
    ].join('\n') });
    const accepted = (info?.accepted ?? []).map(value => typeof value === 'string' ? value.toLowerCase() : value?.address?.toLowerCase());
    if (!accepted.includes(options.to.toLowerCase()) || info?.rejected?.length) throw Object.assign(new Error(), { code: 'EENVELOPE' });
    return { connectionVerified: true, messageSent: true, ...(mail.mode === "smtp" ? { smtpAccepted: true } : { providerAccepted: true }), inboxConfirmed: false, runId };
  } catch (error) { throw new Error(safeSmtpError(error)); }
  finally { await mailer.close?.(); }
}

async function main() {
  try {
    const options = parseMailCheckArgs(process.argv.slice(2));
    if (options.help) { console.log(HELP); return; }
    const result = await runMailCheck({ mail: config.mail, options });
    console.log(JSON.stringify(result, null, 2));
    console.log(result.messageSent ? 'The mail service accepted the test message. Inbox arrival and sender authentication still need verification.' : (result.connectionVerified ? 'SMTP connection verified. No email sent; sender authorization and inbox delivery are not verified.' : 'Resend configuration checked locally. No API call or email sent; key validity and delivery remain unverified.'));
  } catch (error) {
    // CLI/config validation uses fixed local messages; SMTP failures are sanitized above.
    console.error(error instanceof Error && error.name === 'Error' ? error.message : 'Invalid arguments. Use --help.');
    process.exitCode = 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
