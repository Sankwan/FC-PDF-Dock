import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import upng from '@pdf-lib/upng';
import { PDFDocument, PDFName, PDFArray, PDFRawStream, decodePDFRawStream, degrees } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { createMailer } from '../src/mailer.js';
import { applySignature, inspectPdf, pagePlacer, validateFields } from '../src/signing-pdf.js';

const ORIGIN = 'http://pdfdock.test', secret = 'signing-test-secret-'.repeat(3);
const hash = v => crypto.createHmac('sha256', secret).update(v).digest('hex');
const rgba = new Uint8Array(40 * 12 * 4);
for (let i = 0; i < rgba.length; i += 4) { rgba[i] = 20; rgba[i + 1] = 35; rgba[i + 2] = 50; rgba[i + 3] = 255; }
const signature = 'data:image/png;base64,' + Buffer.from(upng.default.encode([rgba.buffer], 40, 12, 0)).toString('base64');
const inviteToken = r => `${r.id}.${hash('signing-invitation:' + r.id)}`;
async function fixture(t, overrides = {}) {
  let clock = Date.parse('2026-12-22T09:00:00Z');
  const store = openDb(overrides.file ?? ':memory:'), mailer = createMailer({ mode: 'memory' });
  const config = { publicUrl: ORIGIN, emailDomain: 'fc.gov.gh', allowlistFile: '', secret, signingEnabled: true, signingRetentionDays: 30, signingStorageMB: 32, requestsPerIpPerHour: 1000, trustProxy: false, cookieName: 'pdfdock_session', ...overrides };
  const app = createApp({ config, store, mailer, now: () => clock });
  const server = http.createServer(app);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await new Promise(resolve => server.close(resolve)); store.db.close(); });
  const cookie = who => { store.q.insertUser.run(who, clock); const key = crypto.randomBytes(32).toString('base64url'); store.q.insertSession.run(hash(key), who, clock + 60 * 86400000); return `pdfdock_session=${key}`; };
  const staff = cookie('sender.person@fc.gov.gh'), other = cookie('other.person@fc.gov.gh');
  const call = async (method, url, body, auth = staff, origin = ORIGIN) => {
    const response = await fetch(base + '/api/signing' + url, { method, headers: { Origin: origin, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(auth?.startsWith('pdfdock_session=') ? { Cookie: auth } : auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = response.headers.get('content-type')?.includes('application/pdf') ? Buffer.from(await response.arrayBuffer()) : await response.json();
    return { status: response.status, body: data, headers: response.headers };
  };
  const doc = await PDFDocument.create(); doc.addPage([600, 800]); doc.addPage([600, 800]).setRotation(degrees(90));
  const payload = { clientRequestId: crypto.randomUUID(), title: 'Signing test', filename: 'agreement.pdf', message: 'Please review.', pdf: Buffer.from(await doc.save()).toString('base64'), recipients: [{ name: 'First Person', email: 'first@example.com' }, { name: 'Second Person', email: 'second@example.com' }], fields: [{ recipient: 0, page: 0, x: 50, y: 100, w: 180, h: 70 }, { recipient: 1, page: 1, x: 50, y: 200, w: 180, h: 70 }], consent: true };
  const create = async (changes = {}) => { const result = await call('POST', '/requests', { ...payload, clientRequestId: crypto.randomUUID(), ...changes }); assert.equal(result.status, 201, JSON.stringify(result.body)); await app.maintenance(); return (await call('GET', '/requests/' + result.body.id)).body; };
  const verify = async r => {
    const link = inviteToken(r);
    assert.equal((await call('POST', '/recipient/code', {}, link)).status, 200);
    const code = mailer.sent.at(-1).text.match(/\b\d{6}\b/)[0];
    const result = await call('POST', '/recipient/verify', { code }, link);
    assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body.token;
  };
  return { store, mailer, app, call, payload, create, verify, staff, other, config, advance: ms => { clock += ms; }, now: () => clock };
}

test('complete sequential signing, mailbox verification, ownership and final copies', async t => {
  const f = await fixture(t), e = await f.create();
  assert.equal(f.mailer.sent.length, 1);
  assert.equal(f.mailer.sent[0].to, 'first@example.com');
  assert.match(f.mailer.sent[0].text, /\/signing\/receive#invite=/);
  assert.equal((await f.call('GET', '/requests/' + e.id, undefined, f.other)).status, 404);
  assert.equal((await f.call('GET', '/requests', undefined, null)).status, 401);
  assert.equal((await f.call('GET', '/recipient/pdf', undefined, inviteToken(e.recipients[0]))).status, 401);
  assert.equal((await f.call('POST', '/recipient/code', {}, inviteToken(e.recipients[1]))).status, 409);
  const first = await f.verify(e.recipients[0]);
  const detail = await f.call('GET', '/recipient', undefined, first);
  assert.equal(detail.body.fields.length, 1); assert.equal(detail.body.fields[0].recipient, 0);
  assert.equal((await f.call('POST', '/recipient/sign', { version: 1, signature }, first)).status, 400);
  assert.equal((await f.call('POST', '/recipient/sign', { version: 7, consent: true, signature }, first)).status, 409);
  assert.equal((await f.call('POST', '/recipient/sign', { version: 1, consent: true, signature, fields: [{ recipient: 1 }] }, first)).status, 400);
  const signed = await f.call('POST', '/recipient/sign', { version: 1, consent: true, signature }, first);
  assert.equal(signed.status, 200); assert.equal(signed.body.version, 2);
  assert.equal(f.mailer.sent.at(-1).to, 'second@example.com');
  assert.equal((await f.call('POST', '/recipient/sign', { version: 1, consent: true, signature }, first)).status, 200);
  assert.equal((await f.call('GET', '/recipient/pdf', undefined, first)).status, 409);
  const second = await f.verify(e.recipients[1]);
  const done = await f.call('POST', '/recipient/sign', { version: 2, consent: true, signature }, second);
  assert.equal(done.body.status, 'completed'); assert.equal(done.body.version, 3);
  const pdf = await f.call('GET', '/recipient/pdf', undefined, first);
  assert.equal(pdf.status, 200); assert.equal(pdf.headers.get('cache-control'), 'no-store');
  assert.equal((await PDFDocument.load(pdf.body)).getPageCount(), 2);
  assert.equal(f.mailer.sent.filter(m => m.subject.includes('completed')).length, 3);
  const final = (await f.call('GET', '/requests/' + e.id)).body;
  assert.equal(final.events.filter(e => e.type === 'signed').length, 2);
  assert.ok(final.recipients.every(r => r.status === 'signed'));
  assert.equal((await f.call('POST', '/requests/' + e.id + '/void', {})).status, 409);
  assert.equal((await f.call('GET', '/requests/' + e.id + '/activity')).body.note.includes('not a certified'), true);
});

test('fieldless requests let each recipient place signatures; retries persist one signed revision', async t => {
  const f = await fixture(t), e = await f.create({ fields: undefined });
  assert.deepEqual(e.fields, []);
  const first = await f.verify(e.recipients[0]);
  const detail = (await f.call('GET', '/recipient', undefined, first)).body;
  assert.equal(detail.placementRequired, true); assert.equal(detail.recipient.position, 0);
  assert.equal((await f.call('POST', '/recipient/sign', { version: 1, consent: true, signature }, first)).status, 400);
  const fields = [f.payload.fields[0], { ...f.payload.fields[1], recipient: 0 }];
  for (const badFields of [[], [{ ...fields[0], recipient: 1 }], [{ ...fields[0], x: 590 }], [fields[0], fields[0]], [{ ...fields[0], page: 99 }], [{ ...fields[0], w: -1 }]]) {
    assert.equal((await f.call('POST', '/recipient/sign', { version: 1, consent: true, signature, fields: badFields }, first)).status, 400);
  }
  assert.equal((await f.call('POST', '/recipient/sign', { version: 9, consent: true, signature, fields }, first)).status, 409);
  assert.equal((await f.call('POST', '/recipient/sign', { version: 1, consent: false, signature, fields }, first)).status, 400);
  const results = await Promise.all([1, 2].map(() => f.call('POST', '/recipient/sign', { version: 1, consent: true, signature, fields }, first)));
  assert.ok(results.every(r => r.status === 200));
  const after = (await f.call('GET', '/requests/' + e.id)).body;
  assert.equal(after.version, 2); assert.equal(after.fields.length, 2);
  assert.equal(after.events.filter(x => x.type === 'signed').length, 1);
  assert.match(after.events.find(x => x.type === 'signed').detail, /recipient placed signature/);
  const second = await f.verify(e.recipients[1]);
  const next = (await f.call('GET', '/recipient', undefined, second)).body;
  assert.equal(next.placementRequired, true); assert.equal(next.recipient.position, 1);
  const placed = { recipient: 1, page: 1, x: 400, y: 400, w: 180, h: 70 };
  assert.equal((await f.call('POST', '/recipient/sign', { version: 2, consent: true, signature, fields: [placed] }, second)).body.status, 'completed');
  const final = (await f.call('GET', '/requests/' + e.id)).body;
  assert.equal(final.fields.length, 3); assert.equal(final.version, 3);
  const pdf = await PDFDocument.load((await f.call('GET', '/recipient/pdf', undefined, second)).body);
  for (const page of pdf.getPages()) assert.ok(page.node.Resources().lookup(PDFName.of('XObject')).keys().length >= 1);
  assert.equal(pdf.getPage(1).getRotation().angle, 90);
  const empty = await f.create({ fields: [] }); assert.deepEqual(empty.fields, []);
});

test('mixed requests allow dragging own suggested fields and validate later placement against prior signatures', async t => {
  const f = await fixture(t), e = await f.create({ fields: [f.payload.fields[0]] });
  const first = await f.verify(e.recipients[0]);
  assert.equal((await f.call('GET', '/recipient', undefined, first)).body.placementRequired, false);
  const own = (await f.call('GET', '/recipient', undefined, first)).body.fields[0];
  for (const fields of [[], [{ ...own, recipient: 1 }], [{ ...own, page: 1 }], [{ ...own, id: 'another-field' }], [{ ...own, x: 590 }]]) {
    assert.equal((await f.call('POST', '/recipient/sign', { version: 1, consent: true, signature, fields }, first)).status, 400);
  }
  const moved = await f.call('POST', '/recipient/sign', { version: 1, consent: true, signature, fields: [{ ...own, x: 300, w: 200, h: 80 }] }, first);
  assert.equal(moved.status, 200);
  const after = (await f.call('GET', '/requests/' + e.id)).body;
  assert.equal(after.fields[0].x, 300); assert.equal(after.fields[0].w, 200); assert.equal(after.fields[0].h, 80);
  const second = await f.verify(e.recipients[1]);
  assert.equal((await f.call('GET', '/recipient', undefined, second)).body.placementRequired, true);
  assert.equal((await f.call('POST', '/recipient/sign', { version: 2, consent: true, signature, fields: [{ ...own, x: 300, recipient: 1 }] }, second)).status, 400);
  const done = await f.call('POST', '/recipient/sign', { version: 2, consent: true, signature, fields: [f.payload.fields[1]] }, second);
  assert.equal(done.status, 200); assert.equal(done.body.status, 'completed');
});

test('optional fields reserve room for unassigned recipients within the existing 100-field bound', () => {
  const pages = [{ width: 600, height: 800 }];
  const fields = Array.from({ length: 100 }, (_, i) => ({ recipient: 0, page: 0, x: (i % 10) * 60, y: Math.floor(i / 10) * 35, w: 60, h: 35 }));
  assert.throws(() => validateFields(fields, pages, 2, { requireEachRecipient: false }), /room/);
  assert.equal(validateFields(fields.slice(0, 99), pages, 2, { requireEachRecipient: false }).length, 99);
  assert.deepEqual(validateFields([], pages, 2, { requireEachRecipient: false }), []);
  assert.throws(() => validateFields([...fields, fields[0]], pages, 1, { requireEachRecipient: false }), /100/);
});

test('wrong, reused, concurrent and expired mailbox codes cannot grant extra sessions', async t => {
  const f = await fixture(t), e = await f.create(), link = inviteToken(e.recipients[0]);
  await f.call('POST', '/recipient/code', {}, link);
  const code = f.mailer.sent.at(-1).text.match(/\b\d{6}\b/)[0];
  assert.equal((await f.call('POST', '/recipient/verify', { code: code === '000000' ? '111111' : '000000' }, link)).status, 400);
  const raced = await Promise.all([f.call('POST', '/recipient/verify', { code }, link), f.call('POST', '/recipient/verify', { code }, link)]);
  assert.deepEqual(raced.map(r => r.status).sort(), [200, 400]);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) n FROM signing_sessions').get().n, 1);
  f.advance(61000); await f.call('POST', '/recipient/code', {}, link); f.advance(601000);
  assert.equal((await f.call('POST', '/recipient/verify', { code: f.mailer.sent.at(-1).text.match(/\b\d{6}\b/)[0] }, link)).status, 400);
  f.advance(3600001);
  assert.equal((await f.call('GET', '/recipient', undefined, raced.find(r => r.status === 200).body.token)).status, 401);
});

test('duplicate concurrent signatures commit exactly one PDF revision and next invitation', async t => {
  const f = await fixture(t), e = await f.create(), access = await f.verify(e.recipients[0]);
  const results = await Promise.all([1, 2].map(() => f.call('POST', '/recipient/sign', { version: 1, consent: true, signature }, access)));
  assert.ok(results.every(r => r.status === 200));
  const result = (await f.call('GET', '/requests/' + e.id)).body;
  assert.equal(result.version, 2); assert.equal(result.events.filter(e => e.type === 'signed').length, 1);
  assert.equal(f.mailer.sent.filter(m => m.to === 'second@example.com').length, 1);
});

test('cancellation and decline revoke signing and suppress future invitations', async t => {
  const f = await fixture(t), e = await f.create(), access = await f.verify(e.recipients[0]);
  assert.equal((await f.call('POST', '/requests/' + e.id + '/void', { reason: 'Wrong document' })).status, 200);
  assert.equal((await f.call('POST', '/recipient/sign', { version: 1, consent: true, signature }, access)).status, 410);
  assert.equal((await f.call('GET', '/recipient/pdf', undefined, access)).status, 410);
  const next = await f.create(), a = await f.verify(next.recipients[0]);
  assert.equal((await f.call('POST', '/recipient/decline', { reason: 'Please correct the terms' }, a)).status, 200);
  assert.equal((await f.call('GET', '/requests/' + next.id)).body.status, 'declined');
  assert.equal(f.mailer.sent.some(m => m.to === 'second@example.com'), false);
});

test('malformed PDFs, assignment errors, overlap, missing consent, quotas and origins', async t => {
  const f = await fixture(t);
  for (const change of [{ pdf: 'ZmFrZQ==' }, { fields: 'invalid' }, { fields: [{ ...f.payload.fields[0], recipient: 2 }] }, { consent: false }, { recipients: [{ name: 'A', email: 'a@example.com' }, { name: 'B', email: 'A@example.com' }] }, { expiresDays: 0 }, { fields: [{ ...f.payload.fields[0], x: 590 }, f.payload.fields[1]] }, { fields: [f.payload.fields[0], { ...f.payload.fields[0], recipient: 1 }] }]) assert.equal((await f.call('POST', '/requests', { ...f.payload, ...change })).status, 400);
  assert.equal((await f.call('POST', '/requests', f.payload, null)).status, 401);
  assert.equal((await f.call('POST', '/requests', f.payload, f.staff, 'https://elsewhere.test')).status, 403);
  assert.equal(f.mailer.sent.length, 0);
  assert.throws(() => validateFields([{ recipient: 0, page: 0, x: NaN, y: 1, w: 100, h: 60 }], [{ width: 600, height: 800 }], 1));
});

test('phone pairing has separate capabilities, one submission, one collection and expiration', async t => {
  const f = await fixture(t);
  assert.equal((await f.call('POST', '/captures', {}, null)).status, 401);
  const p = (await f.call('POST', '/captures', {})).body;
  const phone = new URLSearchParams(new URL(p.url).hash.slice(1)).get('token');
  assert.equal((await f.call('GET', '/captures/' + p.id, undefined, phone)).status, 401);
  assert.equal((await f.call('GET', '/phone/' + p.id, undefined, p.ownerToken)).status, 401);
  assert.equal((await f.call('POST', '/phone/' + p.id, { signature: 'not-a-png' }, phone)).status, 400);
  assert.equal((await f.call('POST', '/phone/' + p.id, { signature }, phone)).status, 200);
  assert.equal((await f.call('POST', '/phone/' + p.id, { signature }, phone)).status, 409);
  assert.equal((await f.call('GET', '/phone/' + p.id, undefined, phone)).body.signature, undefined);
  assert.equal((await f.call('POST', '/captures/' + p.id + '/consume', {}, p.ownerToken)).body.signature, signature);
  assert.equal((await f.call('POST', '/captures/' + p.id + '/consume', {}, p.ownerToken)).status, 410);
  const another = (await f.call('POST', '/captures', {})).body; f.advance(300001);
  assert.equal((await f.call('GET', '/captures/' + another.id, undefined, another.ownerToken)).status, 410);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) n FROM signing_captures').get().n, 0);
});

test('SMTP failure preserves documents and retries survive process/database restart', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfdock-signing-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = await fixture(t, { file: path.join(dir, 'sign.sqlite') });
  const send = f.mailer.send;
  f.mailer.send = async () => { throw Error('SMTP unavailable'); };
  const e = await f.create(); assert.equal(e.notifications[0].state, 'retrying');
  assert.equal((await f.call('GET', '/requests/' + e.id + '/pdf')).status, 200);
  const reopened = openDb(path.join(dir, 'sign.sqlite'));
  assert.equal(reopened.db.prepare('SELECT state FROM signing_outbox').get().state, 'retrying'); reopened.db.close();
  f.mailer.send = send; f.advance(61000); await f.app.maintenance();
  const updated = (await f.call('GET', '/requests/' + e.id)).body;
  assert.equal(updated.notifications[0].state, 'sent'); assert.equal(f.mailer.sent.length, 1);
  const access = await f.verify(e.recipients[0]);
  f.mailer.send = async () => { throw Error('SMTP unavailable'); };
  assert.equal((await f.call('POST', '/recipient/sign', { version: 1, consent: true, signature }, access)).body.version, 2);
  assert.equal((await f.call('GET', '/requests/' + e.id)).body.recipients[0].status, 'signed');
});

test('expiry, retention, reminder limits, opt-in and recipient phone access', async t => {
  const f = await fixture(t), e = await f.create(), access = await f.verify(e.recipients[0]);
  assert.equal((await f.call('POST', '/captures', {}, access)).status, 201);
  assert.equal((await f.call('POST', '/requests/' + e.id + '/resend', {})).status, 200);
  assert.equal((await f.call('POST', '/requests/' + e.id + '/resend', {})).status, 429);
  f.advance(15 * 86400000);
  assert.equal((await f.call('GET', '/requests/' + e.id)).body.status, 'expired');
  assert.equal((await f.call('POST', '/recipient/code', {}, inviteToken(e.recipients[0]))).status, 410);
  f.advance(30 * 86400000); await f.app.maintenance();
  assert.equal((await f.call('GET', '/requests/' + e.id)).status, 404);
  for (const table of ['signing_recipients','signing_sessions','signing_events','signing_outbox']) assert.equal(f.store.db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n, 0);
  const off = await fixture(t, { signingEnabled: false });
  assert.equal((await off.call('GET', '/capabilities', undefined, null)).body.enabled, false);
  assert.equal((await off.call('POST', '/captures', {})).status, 503);
});

test('crop/rotation geometry, certificate rejection and server stamping preserve page structure', async () => {
  for (const rotation of [0, 90, 180, 270]) {
    const d = await PDFDocument.create(), p = d.addPage([600, 800]); p.setCropBox(20, 30, 500, 700); p.setRotation(degrees(rotation));
    const input = await d.save(), pages = await inspectPdf(input);
    assert.deepEqual(pages[0], rotation % 180 ? { width: 700, height: 500 } : { width: 500, height: 700 });
    const before = pagePlacer(p).at(0, 0);
    assert.deepEqual(before, rotation === 0 ? { x: 20, y: 730 } : rotation === 90 ? { x: 20, y: 30 } : rotation === 180 ? { x: 520, y: 30 } : { x: 520, y: 730 });
    const result = await PDFDocument.load(await applySignature(input, signature, [{ page: 0, x: 50, y: 80, w: 180, h: 70 }], 'test'));
    assert.equal(result.getPage(0).getRotation().angle, rotation); assert.equal(result.getPage(0).getCropBox().x, 20);
    assert.equal(result.getPage(0).node.Resources().lookup(PDFName.of('XObject')).keys().length, 1);
    const contents = result.getPage(0).node.Contents();
    const streams = contents instanceof PDFArray ? Array.from({ length: contents.size() }, (_, i) => contents.lookup(i)) : [contents];
    const operators = streams.filter(s => s instanceof PDFRawStream).map(s => Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')).join('\n');
    assert.match(operators, /\bDo\b/); // Signature image is present.
    assert.doesNotMatch(operators, /\b(?:BT|Tj|TJ)\b/); // No visible date/text was added.
    assert.equal(result.getSubject(), 'PDFDock signing request test');
  }
  const certified = await PDFDocument.create(); certified.addPage();
  certified.context.register(certified.context.obj({ ByteRange: [0, 1, 2, 3] }));
  await assert.rejects(inspectPdf(await certified.save()), /certificate/);
});


test('retries and concurrent creation return one request and do not send duplicate invitations', async t => {
  const f = await fixture(t);
  const responses = await Promise.all([f.call('POST', '/requests', f.payload), f.call('POST', '/requests', f.payload)]);
  assert.ok(responses.every(r => [200,201].includes(r.status)));
  assert.equal(responses[0].body.id, responses[1].body.id);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) n FROM signing_envelopes').get().n, 1);
  assert.equal(f.mailer.sent.length, 1);
  assert.equal((await f.call('POST', '/requests', { ...f.payload, title: 'Changed' })).status, 409);
});


test('slow SMTP does not block request creation, and disabling signing does not suspend retention', { timeout: 3000 }, async t => {
  const f = await fixture(t);
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  f.mailer.send = async () => barrier;
  t.after(() => release());
  const response = await f.call('POST', '/requests', f.payload);
  assert.equal(response.status, 201);
  assert.equal(response.body.notifications[0].state, 'queued');
  release(); await f.app.maintenance();
  assert.equal((await f.call('GET', '/requests/' + response.body.id)).body.notifications[0].state, 'sent');
  f.advance(45 * 86400000);
  const disabled = createApp({ config: { ...f.config, signingEnabled: false }, store: f.store, mailer: f.mailer, now: f.now });
  await disabled.maintenance();
  assert.equal(f.store.db.prepare('SELECT COUNT(*) n FROM signing_envelopes').get().n, 0);
});
