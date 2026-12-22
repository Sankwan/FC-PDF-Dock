import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMailCheckArgs, runMailCheck, safeSmtpError } from '../src/mail-check.js';

const mail = { mode: 'smtp', from: 'PDFDock <test@example.com>', smtp: { host: 'smtp.example.com', port: 587, secure: false, user: 'account', pass: 'private-test-secret' } };
function fixture() {
  const calls = [];
  return { calls, verify: async () => { calls.push('verify'); return true; }, send: async msg => { calls.push(msg); return { accepted: ['tester@example.com'], rejected: [] }; }, close: async () => { calls.push('close'); } };
}
test('default mail check verifies SMTP without sending anything', async () => {
  const mailer = fixture();
  const result = await runMailCheck({ mail, options: parseMailCheckArgs([]), mailer });
  assert.deepEqual(mailer.calls, ['verify', 'close']);
  assert.equal(result.messageSent, false); assert.equal(result.inboxConfirmed, false);
});
test('live test requires an explicit send flag and a single valid recipient', () => {
  for (const args of [['--to','tester@example.com'], ['--send-test'], ['--send-test','--to','a@example.com,b@example.com'], ['--send-test','--to','a@example.com\r\nBcc:b@example.com']]) assert.throws(() => parseMailCheckArgs(args));
  assert.equal(parseMailCheckArgs(['--help']).help, true);
});
test('SMTP acceptance produces a traceable synthetic message without private signing data', async () => {
  const mailer = fixture();
  const result = await runMailCheck({ mail, options: parseMailCheckArgs(['--send-test','--to','tester@example.com']), mailer, makeRunId: () => 'test-reference' });
  const message = mailer.calls[1];
  assert.equal(message.to, 'tester@example.com'); assert.match(message.subject, /\[PDFDock TEST\].*test-reference/);
  assert.doesNotMatch(message.text, /private-test-secret|#invite=|#token=/);
  assert.equal(result.smtpAccepted, true); assert.equal(result.inboxConfirmed, false);
});
test('fake mail modes, missing secrets and invalid TLS port combinations fail before connecting', async () => {
  for (const invalid of [{ ...mail, mode: 'console' }, { ...mail, mode: 'memory' }, { ...mail, smtp: { ...mail.smtp, host: '' } }, { ...mail, smtp: { ...mail.smtp, pass: '' } }, { ...mail, smtp: { ...mail.smtp, secure: true } }]) {
    const mailer = fixture(); await assert.rejects(runMailCheck({ mail: invalid, options: {}, mailer })); assert.equal(mailer.calls.length, 0);
  }
});
test('authentication and recipient failures are sanitized and never called inbox success', async () => {
  const mailer = fixture(); mailer.verify = async () => { throw Object.assign(new Error('private-test-secret'), { code: 'EAUTH' }); };
  await assert.rejects(runMailCheck({ mail, options: {}, mailer }), error => error.message.includes('EAUTH') && !error.message.includes('private-test-secret'));
  assert.equal(mailer.calls.at(-1), 'close');
  const rejected = fixture(); rejected.send = async () => ({ accepted: [], rejected: ['tester@example.com'] });
  await assert.rejects(runMailCheck({ mail, options: { sendTest: true, to: 'tester@example.com' }, mailer: rejected }), /EENVELOPE/);
  assert.doesNotMatch(safeSmtpError(new Error('private-test-secret')), /private-test-secret/);
});
