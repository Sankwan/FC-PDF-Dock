import crypto from 'node:crypto';
import { decodePdf, inspectPdf, validateFields, validateSignature, applySignature } from './signing-pdf.js';

const id = () => crypto.randomBytes(18).toString('base64url');
const token = () => crypto.randomBytes(32).toString('base64url');
const problem = (status, message) => { throw Object.assign(new Error(message), { status }); };
const text = (v, max = 200) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const email = v => text(v, 254).toLowerCase();
const validEmail = v => /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/.test(v) && !/[\r\n]/.test(v);

// Larger than auth bodies, but bounded before JSON parsing. Never log input/tokens.
function readBody(req, max = 23 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) {
      req.resume(); reject(Object.assign(new Error('Expected a JSON request.'), { status: 415 })); return;
    }
    let size = 0, exceeded = false;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > max) {
        if (!exceeded) { exceeded = true; chunks.length = 0; reject(Object.assign(new Error('This upload is too large. Use a PDF up to 15 MB.'), { status: 413 })); }
      } else if (!exceeded) chunks.push(chunk);
    });
    req.on('end', () => {
      if (exceeded) return;
      try { const value = JSON.parse(Buffer.concat(chunks).toString()); if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(); resolve(value); }
      catch { reject(Object.assign(new Error('The request could not be read.'), { status: 400 })); }
    });
    req.on('error', reject);
    req.on('aborted', () => reject(Object.assign(new Error('The upload was interrupted. Try again.'), { status: 400 })));
  });
}

export function createSigning({ config, store, mailer, now, currentSession, send, fail, originOk, clientIp }) {
  const db = store.db;
  const enabled = config.signingEnabled === true;
  const secret = config.secret || 'dev-only-secret-do-not-use-in-production';
  const hash = value => crypto.createHmac('sha256', secret).update(value).digest('hex');
  const bearer = req => /^Bearer ([A-Za-z0-9_.-]{20,160})$/.exec(req.headers.authorization || '')?.[1] || '';
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const transaction = fn => { db.exec('BEGIN IMMEDIATE'); try { const v = fn(); db.exec('COMMIT'); return v; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const event = (eid, type, actor, detail = '') => run('INSERT INTO signing_events(envelope_id,type,actor,at,detail) VALUES(?,?,?,?,?)', eid, type, actor, now(), detail);
  const recipients = eid => all('SELECT * FROM signing_recipients WHERE envelope_id=? ORDER BY position', eid);
  const invitation = rid => `${rid}.${hash('signing-invitation:' + rid)}`;
  const invitationUrl = rid => `${config.publicUrl}/signing/receive#invite=${invitation(rid)}`;
  const limited = (scope, max, window = 3600000) => {
    if (one('SELECT COUNT(*) n FROM signing_limits WHERE scope=? AND at>?', scope, now() - window).n >= max) problem(429, 'Too many attempts. Please wait and try again.');
    run('INSERT INTO signing_limits(scope,at) VALUES(?,?)', scope, now());
  };
  const owner = req => { const s = currentSession(req); if (!s) problem(401, 'Sign in with your staff account to send or manage signing requests.'); return s.email; };
  const owned = (req, eid) => { const who = owner(req); const e = one('SELECT * FROM signing_envelopes WHERE id=? AND owner=?', eid, who); if (!e) problem(404, 'Signing request not found.'); return e; };
  const getEnvelope = eid => { const e = one('SELECT * FROM signing_envelopes WHERE id=?', eid); if (!e) problem(410, 'This request is no longer available. Ask the sender for a new invitation.'); return e; };
  const invitationRecipient = req => {
    const key = bearer(req), [rid] = key.split('.');
    if (!same(key, invitation(rid))) problem(401, 'This invitation is invalid. Open the full link in your email.');
    const r = one('SELECT * FROM signing_recipients WHERE id=?', rid);
    if (!r) problem(410, 'This invitation has expired or was removed. Contact the sender.');
    return r;
  };
  const sessionRecipient = req => {
    const r = one('SELECT r.* FROM signing_sessions s JOIN signing_recipients r ON r.id=s.recipient_id WHERE s.hash=? AND s.expires_at>?', hash(bearer(req)), now());
    if (!r) problem(401, 'Your verification session has expired. Open your invitation and verify again.');
    return r;
  };
  const assertAvailable = (e, r, signing = false) => {
    if (e.status === 'completed' && !signing && r.status === 'signed') return;
    if (e.status !== 'pending' || e.expires_at <= now()) problem(410, e.status === 'declined' ? 'A recipient declined this request. Contact the sender.' : 'This signing request has ended or expired. Contact the sender.');
    if (r.status !== 'active') problem(409, r.status === 'signed' ? 'You have already signed. The remaining recipients are still signing.' : 'It is not your turn to sign yet. Wait for your invitation.');
  };
  const queue = (e, kind, to, rid = null) => run('INSERT INTO signing_outbox(id,envelope_id,recipient_id,email,kind,next_at,created_at) VALUES(?,?,?,?,?,?,?)', id(), e.id, rid, to, kind, now(), now());
  const summary = e => ({ id: e.id, title: e.title, filename: e.filename, message: e.message, sender: e.owner, status: e.status === 'pending' && e.expires_at <= now() ? 'expired' : e.status, version: e.version, created_at: e.created_at, expires_at: e.expires_at, finished_at: e.finished_at, reason: e.reason, pages: JSON.parse(e.pages) });
  const details = e => ({ ...summary(e), fields: JSON.parse(e.fields), recipients: recipients(e.id).map(r => ({ id: r.id, name: r.name, email: r.email, position: r.position, status: r.status, signed_at: r.signed_at, viewed_at: r.viewed_at })), events: all('SELECT type,actor,at,detail FROM signing_events WHERE envelope_id=? ORDER BY id', e.id), notifications: all('SELECT id,email,kind,state,attempts,created_at,sent_at FROM signing_outbox WHERE envelope_id=? ORDER BY created_at,id', e.id) });
  const recipientDetails = (e, r) => {
    const fields = JSON.parse(e.fields).filter(f => f.recipient === r.position);
    return { ...summary(e), recipient: { name: r.name, email: r.email, status: r.status, position: r.position }, fields, placementRequired: fields.length === 0 };
  };
  const binary = (res, e) => { res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(e.filename).replace(/'/g, '%27')}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' }); res.end(e.pdf); };

  let pumping = null;
  function pump() {
    if (!enabled) return Promise.resolve();
    if (pumping) return pumping;
    pumping = (async () => {
      // A single process owns SQLite and this worker. Failed sends remain durable.
      for (const job of all("SELECT * FROM signing_outbox WHERE state IN ('queued','retrying') AND next_at<=? ORDER BY created_at LIMIT 20", now())) {
        const e = one('SELECT * FROM signing_envelopes WHERE id=?', job.envelope_id);
        const r = job.recipient_id ? one('SELECT * FROM signing_recipients WHERE id=?', job.recipient_id) : null;
        if (!e || (job.kind === 'invitation' && (e.status !== 'pending' || e.expires_at <= now() || r?.status !== 'active'))) {
          run("UPDATE signing_outbox SET state='cancelled' WHERE id=?", job.id); continue;
        }
        const link = r ? invitationUrl(r.id) : `${config.publicUrl}/signing/requests`;
        const action = job.kind === 'invitation' ? 'Review and sign' : job.kind === 'completed' ? 'Download the completed PDF' : 'View signing request';
        const subject = job.kind === 'invitation' ? `Signature requested: ${e.title}` : `Signing request ${job.kind}: ${e.title}`;
        const content = [subject, '', `Sent by ${e.owner} using PDFDock.`, e.message, '', action + ':', link, '', job.kind === 'invitation' ? 'Verify a code sent to this mailbox before viewing. Do not forward this private link. The PDF is stored on the PDFDock server for this signing request.' : `Status: ${e.status}. ${e.reason}`, '', `Request expires: ${new Date(e.expires_at).toISOString()}`, 'If unexpected, confirm with the sender using a contact you already trust.'].join('\n');
        try {
          await mailer.send({ to: job.email, subject, text: content, idempotencyKey: `signing-${job.id}` });
          run("UPDATE signing_outbox SET state='sent',sent_at=?,attempts=attempts+1 WHERE id=?", now(), job.id);
        } catch {
          run("UPDATE signing_outbox SET state='retrying',attempts=attempts+1,next_at=? WHERE id=?", now() + Math.min(3600000, 60000 * 2 ** Math.min(job.attempts, 6)), job.id);
        }
      }
    })().finally(() => { pumping = null; });
    return pumping;
  }
  const scheduleMail = () => { void pump().catch(() => { /* Durable jobs remain available to maintenance. */ }); };
  function prune() {
    const t = now();
    run('DELETE FROM signing_captures WHERE expires_at<=?', t);
    run('DELETE FROM signing_sessions WHERE expires_at<=?', t);
    run('DELETE FROM signing_limits WHERE at<?', t - 3600000);
    // Retention also applies when the process was offline at expiry.
    run('DELETE FROM signing_envelopes WHERE COALESCE(finished_at,expires_at)<?', t - Math.max(1, config.signingRetentionDays ?? 30) * 86400000);
  }
  const maintenance = async () => { prune(); if (enabled) await pump(); };

  async function handle(req, res, url) {
    if (!url.pathname.startsWith('/api/signing/')) return false;
    try {
      if (url.pathname === '/api/signing/capabilities' && req.method === 'GET') { send(res, 200, { enabled, maxPdfMB: 15, retentionDays: config.signingRetentionDays ?? 30 }); return true; }
      if (!enabled) problem(503, 'Online signing is not enabled on this server. You can still sign on this device.');
      if (!['GET','HEAD'].includes(req.method) && !originOk(req)) problem(403, 'Request blocked. Open PDFDock directly and try again.');
      prune();
      limited('network:' + hash(clientIp(req)), 1200, 60000);
      const path = url.pathname.slice('/api/signing'.length), method = req.method;
      if (path === '/captures' && method === 'POST') {
        const staff = currentSession(req);
        if (!staff) { const r = sessionRecipient(req); assertAvailable(getEnvelope(r.envelope_id), r, true); }
        limited('capture:' + (staff?.email || hash(bearer(req))), 20);
        const cid = id(), phone = token(), desktop = token(), expires_at = now() + 300000;
        run('INSERT INTO signing_captures(id,owner_hash,phone_hash,expires_at) VALUES(?,?,?,?)', cid, hash(desktop), hash(phone), expires_at);
        send(res, 201, { id: cid, ownerToken: desktop, expires_at, url: `${config.publicUrl}/signing/phone#id=${cid}&token=${phone}` }); return true;
      }
      let match = /^\/(captures|phone)\/([A-Za-z0-9_-]{24})(?:\/(consume))?$/.exec(path);
      if (match) {
        const c = one('SELECT * FROM signing_captures WHERE id=?', match[2]);
        if (!c || c.expires_at <= now()) problem(410, 'This phone link has expired or closed. Create a new QR code on your computer.');
        if (!same(hash(bearer(req)), match[1] === 'phone' ? c.phone_hash : c.owner_hash)) problem(401, 'This phone link is invalid. Scan the QR code again.');
        if (method === 'GET') { send(res, 200, { ready: !!c.signature, expires_at: c.expires_at }); return true; }
        if (match[1] === 'phone' && method === 'POST') {
          if (c.signature) problem(409, 'This signature was already sent. Return to your computer.');
          const body = await readBody(req, 710000); validateSignature(body.signature);
          // Validate compression/image data too, before keeping it for the desktop.
          const { PDFDocument } = await import('pdf-lib');
          try { await (await PDFDocument.create()).embedPng(Buffer.from(body.signature.split(',')[1], 'base64')); } catch { problem(400, 'Draw your signature again; the image could not be read.'); }
          const updated = run('UPDATE signing_captures SET signature=?,submitted_at=? WHERE id=? AND signature IS NULL AND expires_at>?', body.signature, now(), c.id, now());
          if (!updated.changes) problem(409, 'This phone session has already ended.');
          send(res, 200, { ok: true }); return true;
        }
        if (match[1] === 'captures' && method === 'POST' && match[3] === 'consume') {
          const signature = transaction(() => { const row = one('SELECT * FROM signing_captures WHERE id=? AND expires_at>?', c.id, now()); if (!row?.signature) problem(409, 'Waiting for your phone signature.'); run('DELETE FROM signing_captures WHERE id=?', c.id); return row.signature; });
          send(res, 200, { signature }); return true;
        }
        if (match[1] === 'captures' && method === 'DELETE') { run('DELETE FROM signing_captures WHERE id=?', c.id); send(res, 200, { ok: true }); return true; }
      }
      if (path === '/requests' && method === 'GET') {
        const who = owner(req);
        send(res, 200, { items: all('SELECT id,title,filename,status,version,created_at,expires_at,finished_at FROM signing_envelopes WHERE owner=? ORDER BY created_at DESC LIMIT 100', who).map(e => ({ ...e, status: e.status === 'pending' && e.expires_at <= now() ? 'expired' : e.status })) }); return true;
      }
      if (path === '/requests' && method === 'POST') {
        const who = owner(req);
        if (one("SELECT COUNT(*) n FROM signing_envelopes WHERE owner=? AND status='pending' AND expires_at>?", who, now()).n >= 50) problem(429, 'Finish or cancel existing requests before creating more.');
        const body = await readBody(req);
        if (typeof body.clientRequestId !== 'string' || !/^[A-Za-z0-9_-]{20,80}$/.test(body.clientRequestId)) problem(400, 'The request identifier is missing. Refresh this page and try again.');
        const requestHash = hash(JSON.stringify({ ...body, clientRequestId: undefined }));
        const duplicate = () => {
          const row = one('SELECT * FROM signing_submissions WHERE owner=? AND client_id=?', who, body.clientRequestId);
          if (row && row.request_hash !== requestHash) problem(409, 'This request identifier was already used for different content. Refresh the page before sending.');
          return row?.envelope_id;
        };
        const existing = duplicate();
        if (existing) { send(res, 200, details(getEnvelope(existing))); return true; }
        limited('create:' + who, 20);
        const pdf = decodePdf(body.pdf);
        const pages = await inspectPdf(pdf);
        if (!Array.isArray(body.recipients) || body.recipients.length < 1 || body.recipients.length > 10) problem(400, 'Add 1 to 10 recipients in signing order.');
        const list = body.recipients.map(r => ({ name: text(r?.name, 100), email: email(r?.email) }));
        if (list.some(r => !r.name || !validEmail(r.email)) || new Set(list.map(r => r.email)).size !== list.length) problem(400, 'Each recipient needs a name and a different valid email address.');
        const fields = validateFields(body.fields ?? [], pages, list.length, { requireEachRecipient: false }), title = text(body.title);
        if (!title) problem(400, 'Give this request a title.');
        const days = body.expiresDays ?? 14;
        if (!Number.isInteger(days) || days < 1 || days > 30) problem(400, 'Choose an expiry between 1 and 30 days.');
        if (body.consent !== true) problem(400, 'Confirm that the PDF will be uploaded for these recipients.');
        const eid = id(), created = now();
        const resolvedId = transaction(() => {
          const raced = duplicate(); if (raced) return raced;
          if (owner(req) !== who) problem(401, 'Your staff session has expired. Sign in again.');
          const used = one('SELECT COALESCE(SUM(length(pdf)),0) n FROM signing_envelopes').n;
          if (used + pdf.length > (config.signingStorageMB ?? 1024) * 1024 * 1024) problem(503, 'The signing storage is full. Contact ICT.');
          run('INSERT INTO signing_envelopes(id,owner,title,filename,message,pdf,fields,pages,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)', eid, who, title, text(body.filename, 150).replace(/[\r\n\\/]/g, '_') || 'document.pdf', text(body.message, 2000), pdf, JSON.stringify(fields), JSON.stringify(pages), created, created + days * 86400000);
          list.forEach((r, position) => run('INSERT INTO signing_recipients(id,envelope_id,position,name,email,status) VALUES(?,?,?,?,?,?)', id(), eid, position, r.name, r.email, position === 0 ? 'active' : 'waiting'));
          event(eid, 'created', who, `${list.length} sequential recipient(s); ${fields.length} signature field(s)`);
          const first = recipients(eid)[0]; queue({ id: eid }, 'invitation', first.email, first.id);
          run('INSERT INTO signing_submissions(owner,client_id,request_hash,envelope_id) VALUES(?,?,?,?)', who, body.clientRequestId, requestHash, eid);
          return eid;
        });
        scheduleMail(); send(res, 201, details(getEnvelope(resolvedId))); return true;
      }
      match = /^\/requests\/([A-Za-z0-9_-]{24})(?:\/(pdf|activity|resend|void))?$/.exec(path);
      if (match) {
        const e = owned(req, match[1]), action = match[2];
        if (method === 'GET' && !action) { send(res, 200, details(e)); return true; }
        if (method === 'GET' && action === 'pdf') { binary(res, e); return true; }
        if (method === 'GET' && action === 'activity') { send(res, 200, { ...details(e), note: 'Mailbox verification and server activity record; not a certified identity or trusted timestamp.' }); return true; }
        if (method === 'POST' && action === 'resend') {
          if (e.status !== 'pending' || e.expires_at <= now()) problem(409, 'This request has ended.');
          limited('reminder:' + e.id, 1, 60000); limited('reminders:' + e.owner, 30);
          const r = recipients(e.id).find(r => r.status === 'active');
          if (!r) problem(409, 'No recipient is waiting to sign.');
          // An explicit reminder retries failed queued mail immediately, without duplicate jobs.
          const pending = one("SELECT id FROM signing_outbox WHERE envelope_id=? AND recipient_id=? AND kind='invitation' AND state IN ('queued','retrying')", e.id, r.id);
          if (pending) run('UPDATE signing_outbox SET next_at=? WHERE id=?', now(), pending.id); else queue(e, 'invitation', r.email, r.id);
          event(e.id, 'reminder_requested', e.owner); scheduleMail(); send(res, 200, details(getEnvelope(e.id))); return true;
        }
        if (method === 'POST' && action === 'void') {
          const body = await readBody(req, 10000);
          transaction(() => {
            const fresh = getEnvelope(e.id);
            if (fresh.status !== 'pending' || fresh.expires_at <= now()) problem(409, 'Only an active request can be cancelled.');
            run("UPDATE signing_envelopes SET status='voided',finished_at=?,reason=? WHERE id=?", now(), text(body.reason, 500), e.id);
            event(e.id, 'voided', e.owner, text(body.reason, 500));
            for (const r of recipients(e.id).filter(r => r.status !== 'waiting')) queue(e, 'voided', r.email, r.id);
          }); scheduleMail(); send(res, 200, details(getEnvelope(e.id))); return true;
        }
      }
      if (path === '/recipient/code' && method === 'POST') {
        const r = invitationRecipient(req), e = getEnvelope(r.envelope_id); assertAvailable(e, r);
        limited('codes-ip:' + hash(clientIp(req)), 60);
        limited('codes:' + r.id, 5);
        if (r.code_sent && now() - r.code_sent < 60000) problem(429, 'Wait one minute before requesting another code.');
        const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'), codeHash = hash(r.id + ':' + code);
        run('UPDATE signing_recipients SET code_hash=?,code_expires=?,code_sent=?,attempts=0 WHERE id=?', codeHash, now() + 600000, now(), r.id);
        try { await mailer.send({ to: r.email, subject: `${code} is your PDFDock signing code`, text: `Use ${code} to review and sign "${e.title}" from ${e.owner}. This code expires in 10 minutes. Never share this code. If you did not request it, ignore this email.` }); }
        catch { run('UPDATE signing_recipients SET code_hash=NULL WHERE id=? AND code_hash=?', r.id, codeHash); problem(502, 'The code email could not be sent. Wait a minute and try again.'); }
        send(res, 200, { email: r.email.replace(/^(.{1,2}).*(@.*)$/, '$1…$2'), expiresIn: 600 }); return true;
      }
      if (path === '/recipient/verify' && method === 'POST') {
        limited('verify-ip:' + hash(clientIp(req)), 120);
        const body = await readBody(req, 10000);
        const r = invitationRecipient(req), e = getEnvelope(r.envelope_id); assertAvailable(e, r);
        if (!r.code_hash || r.code_expires <= now()) problem(400, 'The code has expired. Request a new one.');
        if (r.attempts >= 5) problem(429, 'Too many incorrect codes. Request a new code.');
        if (!same(hash(r.id + ':' + String(body.code)), r.code_hash)) { run('UPDATE signing_recipients SET attempts=attempts+1 WHERE id=?', r.id); problem(400, 'That code is incorrect. Check your email and try again.'); }
        const access = token();
        transaction(() => {
          // No await between read and consumption: a code can create only one session.
          run('UPDATE signing_recipients SET code_hash=NULL WHERE id=?', r.id);
          run('INSERT INTO signing_sessions(hash,recipient_id,expires_at) VALUES(?,?,?)', hash(access), r.id, now() + 3600000);
          event(e.id, 'mailbox_verified', r.email);
        });
        send(res, 200, { token: access }); return true;
      }
      if (path.startsWith('/recipient')) {
        const r = sessionRecipient(req), e = getEnvelope(r.envelope_id);
        if (path === '/recipient' && method === 'GET') {
          if (r.status === 'signed' && e.status === 'pending' && e.expires_at > now()) { send(res, 200, recipientDetails(e, r)); return true; }
          assertAvailable(e, r);
          if (!r.viewed_at && r.status === 'active') { run('UPDATE signing_recipients SET viewed_at=? WHERE id=?', now(), r.id); event(e.id, 'review_opened', r.email); }
          send(res, 200, recipientDetails(e, r)); return true;
        }
        if (path === '/recipient/pdf' && method === 'GET') { assertAvailable(e, r); binary(res, e); return true; }
        if (path === '/recipient/sign' && method === 'POST') {
          if (r.status === 'signed' && ['pending','completed'].includes(e.status)) { send(res, 200, recipientDetails(e, r)); return true; }
          assertAvailable(e, r, true);
          const body = await readBody(req, 710000);
          if (body.consent !== true) problem(400, 'Agree to apply your signature before finishing.');
          if (body.version !== e.version) problem(409, 'The document changed. Refresh and review it before signing.');
          let fields = JSON.parse(e.fields);
          let ownFields = fields.filter(f => f.recipient === r.position);
          const selfPlaced = ownFields.length === 0;
          if (selfPlaced) {
            if (!Array.isArray(body.fields) || !body.fields.length) problem(400, 'Place your signature on the document before finishing.');
            if (body.fields.some(f => !f || f.recipient !== r.position)) problem(400, 'You can only place your own signature.');
            fields = validateFields([...fields, ...body.fields], JSON.parse(e.pages), recipients(e.id).length, { requireEachRecipient: false });
            ownFields = fields.filter(f => f.recipient === r.position);
          } else if (body.fields !== undefined) {
            // Recipients may move/resize their own suggested positions. Keep
            // the assigned boxes and pages, and never accept edits for others.
            if (!Array.isArray(body.fields) || body.fields.length !== ownFields.length) problem(400, 'Keep each of your signature positions before finishing.');
            const positions = new Map(body.fields.map(f => [f?.id, f]));
            if (positions.size !== ownFields.length || ownFields.some(f => {
              const moved = positions.get(f.id);
              return !moved || moved.recipient !== r.position || moved.page !== f.page;
            })) problem(400, 'You can only move your own signature positions on their assigned pages.');
            fields = validateFields(fields.map(f => f.recipient === r.position ? positions.get(f.id) : f), JSON.parse(e.pages), recipients(e.id).length, { requireEachRecipient: false });
            ownFields = fields.filter(f => f.recipient === r.position);
          }
          const pdf = await applySignature(e.pdf, body.signature, ownFields, e.id);
          transaction(() => {
            const fresh = getEnvelope(e.id), signer = one('SELECT * FROM signing_recipients WHERE id=?', r.id);
            if (signer.status === 'signed') return;
            assertAvailable(fresh, signer, true);
            if (fresh.version !== e.version) problem(409, 'The document changed. Refresh and review it before signing.');
            if (one('SELECT COALESCE(SUM(length(pdf)),0) n FROM signing_envelopes').n - e.pdf.length + pdf.length > (config.signingStorageMB ?? 1024) * 1048576) problem(503, 'The signing storage is full. Your signature has not been committed. Contact ICT.');
            run('UPDATE signing_envelopes SET pdf=?,fields=?,version=version+1 WHERE id=?', pdf, JSON.stringify(fields), e.id);
            run("UPDATE signing_recipients SET status='signed',signed_at=?,code_hash=NULL WHERE id=?", now(), r.id);
            event(e.id, 'signed', r.email, `Version ${e.version + 1}; explicit electronic-signature consent${selfPlaced ? '; recipient placed signature' : ''}`);
            const next = recipients(e.id).find(x => x.status === 'waiting');
            if (next) { run("UPDATE signing_recipients SET status='active' WHERE id=?", next.id); queue(e, 'invitation', next.email, next.id); }
            else {
              run("UPDATE signing_envelopes SET status='completed',finished_at=? WHERE id=?", now(), e.id); event(e.id, 'completed', 'PDFDock');
              queue(e, 'completed', e.owner);
              for (const signer of recipients(e.id)) queue(e, 'completed', signer.email, signer.id);
            }
          });
          scheduleMail(); send(res, 200, recipientDetails(getEnvelope(e.id), one('SELECT * FROM signing_recipients WHERE id=?', r.id))); return true;
        }
        if (path === '/recipient/decline' && method === 'POST') {
          const body = await readBody(req, 10000);
          transaction(() => {
            const fresh = getEnvelope(e.id), signer = one('SELECT * FROM signing_recipients WHERE id=?', r.id); assertAvailable(fresh, signer, true);
            run("UPDATE signing_envelopes SET status='declined',finished_at=?,reason=? WHERE id=?", now(), text(body.reason, 500), e.id);
            run("UPDATE signing_recipients SET status='declined' WHERE id=?", r.id);
            event(e.id, 'declined', r.email, text(body.reason, 500));
            queue(e, 'declined', e.owner);
            for (const prior of recipients(e.id).filter(x => x.status === 'signed')) queue(e, 'declined', prior.email, prior.id);
          }); scheduleMail(); send(res, 200, { ok: true }); return true;
        }
      }
      fail(res, 404, 'not_found', 'Signing endpoint not found.');
    } catch (err) {
      // Do not print errors that may contain a private link or PDF contents.
      if (!res.headersSent) fail(res, err.status || 500, 'signing_error', err.status ? err.message : 'The signing service could not complete this request. Try again.');
    }
    return true;
  }
  handle.maintenance = maintenance;
  return handle;
}
