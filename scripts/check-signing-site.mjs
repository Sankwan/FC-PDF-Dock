// Read-only staging preflight. Does not authenticate, create requests or send email.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

export function signingTestOrigin(input) {
  let url;
  try { url = new URL(input); } catch { throw new Error('Provide the staging HTTPS origin with --url.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) throw new Error('Use an HTTPS origin without credentials, a path, query or private link fragment.');
  if (['localhost','127.0.0.1','[::1]','0.0.0.0'].includes(url.hostname) || url.hostname.endsWith('.localhost')) throw new Error('Use the staging hostname reachable from your phones, not a computer’s localhost address.');
  return url.origin;
}
export async function checkSigningSite(input, fetcher = fetch) {
  const origin = signingTestOrigin(input), checks = [];
  for (const route of ['/signing/phone', '/signing/receive']) {
    const response = await fetcher(origin + route, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'Cache-Control': 'no-cache' } });
    checks.push({ check: route + ' public page', passed: response.status === 200 && /text\/html/i.test(response.headers.get('content-type') || '') });
    checks.push({ check: route + ' no-store', passed: /\bno-store\b/i.test(response.headers.get('cache-control') || '') });
    checks.push({ check: route + ' no-referrer', passed: (response.headers.get('referrer-policy') || '').split(',').map(s => s.trim()).includes('no-referrer') });
    // Consume the body so the underlying HTTP connection can be released.
    await response.arrayBuffer();
  }
  const response = await fetcher(origin + '/api/signing/capabilities', { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'Cache-Control': 'no-cache' } });
  const contentType = response.headers.get('content-type') || '';
  const body = /application\/json/i.test(contentType) ? await response.json().catch(() => null) : (await response.arrayBuffer(), null);
  checks.push({ check: 'Signing API returns JSON', passed: response.status === 200 && body !== null });
  checks.push({ check: 'Online signing enabled', passed: body?.enabled === true });
  checks.push({ check: 'Signing API no-store', passed: /\bno-store\b/i.test(response.headers.get('cache-control') || '') });
  checks.push({ check: 'Retention configured', passed: Number.isInteger(body?.retentionDays) && body.retentionDays > 0 });
  return { origin, checks, passed: checks.every(c => c.passed), physicalPhoneVerified: false, liveEmailVerified: false };
}
async function main() {
  try {
    const { values } = parseArgs({ options: { url: { type: 'string' }, help: { type: 'boolean' } }, allowPositionals: false });
    if (values.help) { console.log('Usage: npm run check:signing-site -- --url https://staging.example.com\nRead-only routing/header/API check. Does not establish physical phone or email delivery success.'); return; }
    const report = await checkSigningSite(values.url);
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exitCode = 1;
  } catch (error) {
    // Never print a supplied private URL or credentials back in an error.
    console.error(error instanceof Error && /Provide the staging|Use an HTTPS|Use the staging/.test(error.message) ? error.message : 'The staging site could not be checked. Verify its address, connectivity and HTTPS certificate.');
    process.exitCode = 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
