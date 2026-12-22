// Additive schema; document data shares the existing backed-up SQLite volume.
export function migrateSigning(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS signing_envelopes (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
      title TEXT NOT NULL, filename TEXT NOT NULL, message TEXT NOT NULL,
      pdf BLOB NOT NULL, fields TEXT NOT NULL, pages TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, finished_at INTEGER,
      reason TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS signing_owner ON signing_envelopes(owner, created_at);
    CREATE TABLE IF NOT EXISTS signing_recipients (
      id TEXT PRIMARY KEY, envelope_id TEXT NOT NULL REFERENCES signing_envelopes(id) ON DELETE CASCADE,
      position INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting', signed_at INTEGER, viewed_at INTEGER,
      code_hash TEXT, code_expires INTEGER, code_sent INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
      UNIQUE(envelope_id, position)
    );
    CREATE TABLE IF NOT EXISTS signing_sessions (
      hash TEXT PRIMARY KEY, recipient_id TEXT NOT NULL REFERENCES signing_recipients(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS signing_events (
      id INTEGER PRIMARY KEY, envelope_id TEXT NOT NULL REFERENCES signing_envelopes(id) ON DELETE CASCADE,
      type TEXT NOT NULL, actor TEXT NOT NULL, at INTEGER NOT NULL, detail TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS signing_outbox (
      id TEXT PRIMARY KEY, envelope_id TEXT NOT NULL REFERENCES signing_envelopes(id) ON DELETE CASCADE,
      recipient_id TEXT REFERENCES signing_recipients(id) ON DELETE CASCADE,
      email TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, created_at INTEGER NOT NULL,
      sent_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS signing_outbox_due ON signing_outbox(state, next_at);
    CREATE TABLE IF NOT EXISTS signing_captures (
      id TEXT PRIMARY KEY, owner_hash TEXT NOT NULL, phone_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL, signature TEXT, submitted_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS signing_submissions (
      owner TEXT NOT NULL, client_id TEXT NOT NULL, request_hash TEXT NOT NULL,
      envelope_id TEXT NOT NULL REFERENCES signing_envelopes(id) ON DELETE CASCADE,
      PRIMARY KEY(owner, client_id)
    );
    CREATE TABLE IF NOT EXISTS signing_limits (scope TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS signing_limits_scope ON signing_limits(scope, at);
  `);
}
