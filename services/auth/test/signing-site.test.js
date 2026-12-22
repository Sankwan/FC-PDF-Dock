import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSigningSite, signingTestOrigin } from '../../../scripts/check-signing-site.mjs';

const fake = (changes = {}) => async url => url.endsWith('/capabilities') ? new Response(JSON.stringify({ enabled: true, retentionDays: 30, ...changes.capabilities }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }) : new Response('<!doctype html><title>PDFDock</title>', { status: changes.pageStatus ?? 200, headers: { 'Content-Type': 'text/html', 'Cache-Control': changes.cache ?? 'no-store', 'Referrer-Policy': 'no-referrer' } });
test('staging origin rejects private fragments, insecure URLs and laptop-localhost addresses', () => {
  for (const url of ['http://staging.example.com','https://localhost','https://127.0.0.1','https://[::1]','https://user:secret@staging.example.com','https://staging.example.com/signing/receive#invite=secret']) assert.throws(() => signingTestOrigin(url));
  assert.equal(signingTestOrigin('https://staging.example.com/'), 'https://staging.example.com');
});
test('routing preflight is read-only and does not assert inbox or physical-device success', async () => {
  const urls = [];
  const result = await checkSigningSite('https://staging.example.com', async (url, init) => { urls.push(url); assert.equal(init.redirect, 'manual'); assert.equal(init.method, undefined); assert.equal(init.body, undefined); return fake()(url); });
  assert.equal(urls.length, 3); assert.equal(result.passed, true); assert.equal(result.physicalPhoneVerified, false); assert.equal(result.liveEmailVerified, false);
});
test('disabled signing, cached pages, login redirects and static API fallbacks fail staging preflight', async () => {
  for (const changes of [{ capabilities: { enabled: false } }, { capabilities: { retentionDays: 0 } }, { cache: 'public, max-age=3600' }, { pageStatus: 302 }]) assert.equal((await checkSigningSite('https://staging.example.com', fake(changes))).passed, false);
  const fallback = async () => new Response('<html>App</html>', { headers: { 'Content-Type': 'text/html', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  assert.equal((await checkSigningSite('https://staging.example.com', fallback)).passed, false);
});
