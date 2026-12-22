// Additive QR Centre migration; existing auth tables and credentials are untouched.
export function migrateCentre(db) {
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS centre_migrations(version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS departments(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS department_memberships(
      email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
      department_id TEXT NOT NULL REFERENCES departments(id),
      role TEXT NOT NULL CHECK(role IN ('member','organizer','department_admin','ict_admin')),
      PRIMARY KEY(email,department_id));
    CREATE TABLE IF NOT EXISTS meetings(
      id TEXT PRIMARY KEY, department_id TEXT NOT NULL REFERENCES departments(id), creator TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL, venue TEXT NOT NULL,
      starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, opens_at INTEGER NOT NULL, closes_at INTEGER NOT NULL,
      audience TEXT NOT NULL CHECK(audience IN ('staff','guests')),
      mode TEXT NOT NULL CHECK(mode IN ('registration','checkin')), pin_hash TEXT,
      status TEXT NOT NULL CHECK(status IN ('open','closed','archived')), fields TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS meetings_department ON meetings(department_id,starts_at);
    CREATE TABLE IF NOT EXISTS registrations(
      id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL REFERENCES meetings(id), staff_email TEXT,
      dedup_key TEXT NOT NULL, idempotency_key TEXT NOT NULL, values_json TEXT NOT NULL,
      fields_snapshot TEXT NOT NULL, attendance TEXT NOT NULL CHECK(attendance IN ('registered','verified','unverified')),
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      UNIQUE(meeting_id,dedup_key), UNIQUE(meeting_id,idempotency_key));
    CREATE UNIQUE INDEX IF NOT EXISTS registrations_verified_staff ON registrations(meeting_id,staff_email) WHERE staff_email IS NOT NULL;
    CREATE INDEX IF NOT EXISTS registrations_meeting ON registrations(meeting_id,created_at);
    CREATE TABLE IF NOT EXISTS qr_codes(
      id TEXT PRIMARY KEY, department_id TEXT NOT NULL REFERENCES departments(id), creator TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL, destination TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('active','disabled','archived')), expires_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS qr_department ON qr_codes(department_id,updated_at);
    CREATE TABLE IF NOT EXISTS qr_destination_history(
      id TEXT PRIMARY KEY, code_id TEXT NOT NULL REFERENCES qr_codes(id), actor TEXT NOT NULL,
      previous TEXT NOT NULL, destination TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS qr_history_code ON qr_destination_history(code_id,created_at);
    CREATE TABLE IF NOT EXISTS centre_visits(
      kind TEXT NOT NULL CHECK(kind IN ('meeting','qr')), object_id TEXT NOT NULL, day TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(kind,object_id,day));
    CREATE TABLE IF NOT EXISTS centre_audit(
      id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, object_id TEXT NOT NULL,
      department_id TEXT NOT NULL, details TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS centre_audit_object ON centre_audit(object_id,created_at);
    INSERT OR IGNORE INTO centre_migrations VALUES(1,CAST(strftime('%s','now') AS INTEGER)*1000);
  `);
}
