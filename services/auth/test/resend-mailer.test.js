import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createResendMailer } from '../src/resend-mailer.js';
import { createMailer } from '../src/mailer.js';
import { runMailCheck } from '../src/mail-check.js';

const config = { mode: 'resend', from: 'PDFDock Test <onboarding@resend.dev>', resendApiKey: 're_private_fixture_key', testRecipient: 'tester@example.com' };
const message = { to: 'tester@example.com', subject: 'Test invitation', text: 'Synthetic test', idempotencyKey: 'signing-fixture-job' };
test('Resend uses HTTPS, fixed endpoint, restricted recipient and stable job idempotency', async () => {
  const calls = [];
  const mailer = createResendMailer(config, { fetcher: async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ id: 'fixture-email-id' }), { status: 200 }); } });
  const result = await mailer.send(message);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(calls[0].init.headers['Idempotency-Key'], message.idempotencyKey);
  const payload = JSON.parse(calls[0].init.body);
  assert.deepEqual(payload.to, ['tester@example.com']);
  assert.equal(payload.from, config.from); assert.equal(payload.idempotencyKey, undefined);
  assert.doesNotMatch(calls[0].init.body, /re_private_fixture_key/);
  assert.deepEqual(result.accepted, ['tester@example.com']); assert.equal(result.provider, 'resend');
});
test('configuration-only check neither sends email nor claims API-key validity', async () => {
  let requests = 0;
  const mailer = createResendMailer(config, { fetcher: async () => { requests++; throw Error(); } });
  assert.deepEqual(await mailer.verify(), { configurationOnly: true });
  const result = await runMailCheck({ mail: config, options: {}, mailer });
  assert.equal(requests, 0); assert.equal(result.configurationChecked, true); assert.equal(result.connectionVerified, false); assert.equal(result.messageSent, false);
});
test('missing key and non-approved recipients fail before any network request', async () => {
  let requests = 0;
  const fetcher = async () => { requests++; throw Error(); };
  await assert.rejects(createResendMailer({ ...config, resendApiKey: '' }, { fetcher }).send(message), /RESEND_API_KEY/);
  const mailer = createResendMailer(config, { fetcher });
  for (const to of ['other@example.com','tester@example.com,other@example.com','tester@example.com\r\nBcc:other@example.com']) await assert.rejects(mailer.send({ ...message, to }));
  assert.equal(requests, 0);
});
test('provider rejection, malformed success and network errors are fixed diagnostics without secrets', async () => {
  for (const [status, code] of [[401,'EAUTH'],[403,'EAUTH'],[429,'ERATELIMIT'],[500,'EMESSAGE']]) {
    const mailer = createResendMailer(config, { fetcher: async () => new Response(JSON.stringify({ message: config.resendApiKey }), { status }) });
    await assert.rejects(mailer.send(message), e => e.code === code && !e.message.includes(config.resendApiKey));
  }
  await assert.rejects(createResendMailer(config, { fetcher: async () => new Response('{}') }).send(message), { code: 'EMESSAGE' });
  await assert.rejects(createResendMailer(config, { fetcher: async () => { throw Error(config.resendApiKey); } }).send(message), e => e.code === 'ECONNECTION' && !e.message.includes(config.resendApiKey));
});
test('factory accepts resend, fails closed on unknown modes, and explicit test send reports provider acceptance only', async () => {
  assert.equal(typeof createMailer(config).send, 'function');
  assert.throws(() => createMailer({ mode: 'resned' }), /Unsupported/);
  const mailer = createResendMailer(config, { fetcher: async () => new Response(JSON.stringify({ id: 'fixture-email-id' })) });
  const result = await runMailCheck({ mail: config, options: { sendTest: true, to: 'tester@example.com' }, mailer });
  assert.equal(result.providerAccepted, true); assert.equal(result.smtpAccepted, undefined); assert.equal(result.inboxConfirmed, false);
});
