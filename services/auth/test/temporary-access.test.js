import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { createMailer } from '../src/mailer.js';
import { validateSignInEmail } from '../src/staff.js';

const EMAIL = 'temporary.owner@gmail.com', ORIGIN = 'http://pdfdock.test';
async function fixture(t, overrides = {}) {
  let clock = Date.parse('2026-12-22T10:00:00Z');
  const store = openDb(':memory:'), mailer = createMailer({ mode: 'memory' });
  const config = {
    publicUrl: ORIGIN, emailDomain: 'fc.gov.gh', allowlistFile: '',
    gmailSignInEnabled: true, secret: 'temporary-access-test-'.repeat(3),
    codeTtlMinutes: 10, codeMaxAttempts: 5, codeResendSeconds: 60,
    codesPerEmailPerHour: 5, requestsPerIpPerHour: 1000, sessionDays: 30,
    cookieSecure: false, cookieName: 'pdfdock_session', trustProxy: false,
    signingEnabled: true, signingRetentionDays: 30, signingStorageMB: 16,
    ...overrides,
  };
  const app = createApp({ config, store, mailer, now: () => clock });
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); store.db.close(); });
  const call = async (path, body, cookie) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Origin: ORIGIN, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const request = email => call('/api/auth/request-code', { email });
  const code = () => mailer.sent.at(-1).text.match(/\b\d{6}\b/)[0];
  const verify = (email = EMAIL, value = code()) => call('/api/auth/verify', { email, code: value });
  return { config, store, mailer, call, request, code, verify, advance: ms => { clock += ms; } };
}

test('Gmail is opt-in, accepts independent mailboxes and rejects malformed or lookalike domains', () => {
  assert.ok(validateSignInEmail(EMAIL, 'fc.gov.gh'));
  assert.ok(validateSignInEmail(EMAIL, 'fc.gov.gh', false));
  assert.ok(validateSignInEmail(EMAIL, 'fc.gov.gh', 'true'));
  for (const email of ['*@gmail.com', 'gmail.com', 'other@example.com', 'owner@gmail.com.evil.test', 'owner@@gmail.com', 'owner@gmail.com\nother@gmail.com']) {
    assert.ok(validateSignInEmail(email, 'fc.gov.gh', true));
  }
  for (const email of [EMAIL, 'anotherperson99@gmail.com', 'temporary.owner+alias@gmail.com']) {
    assert.equal(validateSignInEmail(email, 'fc.gov.gh', true), null);
  }
});

test('all Gmail mailboxes can request their own codes; FC roster rules and blocked accounts remain enforced', async t => {
  // Gmail signup does not need an FC roster entry or grant QR privileges.
  const f = await fixture(t, { allowlistFile: '/nonexistent/pdfdock-test-staff-list' });
  for (const email of ['stranger@example.com', 'temporary.owner@gmail.com.evil.test', 'owner@@gmail.com']) {
    assert.equal((await f.request(email)).status, 400);
  }
  assert.equal((await f.request('new.person@fc.gov.gh')).status, 403);
  assert.equal(f.mailer.sent.length, 0);
  for (const email of ['anotherperson99@gmail.com', 'third.person@gmail.com']) {
    assert.equal((await f.request(email)).status, 200);
    assert.equal(f.mailer.sent.at(-1).to, email);
    assert.equal((await f.verify(email)).status, 200);
  }
  assert.equal((await f.request(' Temporary.Owner@GMAIL.COM ')).status, 200);
  assert.equal(f.mailer.sent.length, 3);
  assert.equal(f.mailer.sent.at(-1).to, EMAIL);
  assert.equal(f.store.q.getUser.get(EMAIL), undefined);
  assert.equal((await f.request(EMAIL)).status, 429);
  assert.equal((await f.verify(EMAIL, f.code() === '000000' ? '111111' : '000000')).status, 400);
  const login = await f.verify();
  assert.equal(login.status, 200);
  assert.equal(login.body.user.email, EMAIL);
  assert.equal((await f.verify()).status, 400);
  const access = await f.call('/api/centre/access', undefined, login.cookie);
  assert.deepEqual(access.body.memberships, []);
  assert.deepEqual(access.body.departments, []);
  f.store.q.setStatus.run('disabled', EMAIL);
  assert.equal((await f.call('/api/auth/me', undefined, login.cookie)).status, 401);
  assert.equal((await f.request(EMAIL)).status, 403);
});

test('disabling Gmail sign-in revokes pending codes, existing sessions and online sender access', async t => {
  const f = await fixture(t);
  await f.request(EMAIL);
  const login = await f.verify();
  assert.equal(login.status, 200);
  f.advance(61000);
  await f.request(EMAIL);
  const pending = f.code();
  f.config.gmailSignInEnabled = false;
  assert.equal((await f.request(EMAIL)).status, 400);
  assert.equal((await f.verify(EMAIL, pending)).status, 400);
  assert.equal(f.store.q.getCode.get(EMAIL), undefined);
  assert.equal((await f.call('/api/auth/me', undefined, login.cookie)).status, 401);
  assert.equal((await f.call('/api/auth/check', undefined, login.cookie)).status, 401);
  assert.equal((await f.call('/api/signing/requests', undefined, login.cookie)).status, 401);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0);
  // Retained user rows cannot reactivate Gmail access. FC accounts still work.
  assert.ok(f.store.q.getUser.get(EMAIL));
  assert.equal((await f.request('normal.person@fc.gov.gh')).status, 200);
  assert.equal((await f.verify('normal.person@fc.gov.gh')).status, 200);
});

test('temporary codes still expire and lock after too many wrong attempts', async t => {
  const f = await fixture(t);
  await f.request(EMAIL);
  const value = f.code(), wrong = value === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await f.verify(EMAIL, wrong)).status, 400);
  assert.equal((await f.verify(EMAIL, value)).status, 429);
  f.advance(61000);
  await f.request(EMAIL);
  const expired = f.code();
  f.advance(600001);
  assert.equal((await f.verify(EMAIL, expired)).body.error, 'code_expired');
});

test('verified temporary Gmail can create its own signing request without department privileges', async t => {
  const f = await fixture(t);
  await f.request(EMAIL);
  const login = await f.verify();
  const doc = await PDFDocument.create(); doc.addPage([600, 800]);
  const result = await f.call('/api/signing/requests', {
    clientRequestId: 'temporary-access-signing-test', title: 'TEST ONLY', filename: 'test.pdf',
    pdf: Buffer.from(await doc.save()).toString('base64'),
    recipients: [{ name: 'Test Recipient', email: 'recipient@example.com' }],
    fields: [{ recipient: 0, page: 0, x: 50, y: 100, w: 180, h: 70 }], consent: true,
  }, login.cookie);
  assert.equal(result.status, 201, JSON.stringify(result.body));
  const detail = await f.call('/api/signing/requests/' + result.body.id, undefined, login.cookie);
  assert.equal(detail.status, 200);
  assert.equal(f.store.db.prepare('SELECT owner FROM signing_envelopes WHERE id=?').get(result.body.id).owner, EMAIL);
  const access = await f.call('/api/centre/access', undefined, login.cookie);
  assert.deepEqual(access.body.memberships, []);
});

test('Gmail mailbox verification cannot become official staff registration or verified staff attendance', async t => {
  const f = await fixture(t);
  await f.request(EMAIL);
  const login = await f.verify();
  const now = Date.parse('2026-12-22T10:00:00Z'), token = 'a'.repeat(32);
  f.store.db.prepare('INSERT INTO departments VALUES(?,?)').run('test', 'Test department');
  f.store.db.prepare('INSERT INTO meetings VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    'test-meeting', 'test', 'organizer.person@fc.gov.gh', token, 'Test meeting', '', 'Test venue',
    now, now + 3600000, now - 60000, now + 3600000, 'staff', 'registration', null, 'open',
    JSON.stringify([{ key: 'name', label: 'Name', type: 'text', required: true, options: [] }]), now, now,
  );
  const path = '/api/centre/public/meetings/' + token + '/registrations';
  const payload = { values: { name: 'Test guest' }, idempotency_key: 'gmail-guest-submission-key' };
  assert.equal((await f.call(path, payload, login.cookie)).status, 401);
  f.store.db.prepare("UPDATE meetings SET audience='guests',mode='checkin' WHERE id='test-meeting'").run();
  const result = await f.call(path, payload, login.cookie);
  assert.equal(result.status, 201, JSON.stringify(result.body));
  const row = f.store.db.prepare('SELECT staff_email,attendance FROM registrations').get();
  assert.equal(row.staff_email, null);
  assert.equal(row.attendance, 'unverified');
});
