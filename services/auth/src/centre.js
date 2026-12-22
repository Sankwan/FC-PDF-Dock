import crypto from "node:crypto";
import { namesFromEmail, validateStaffEmail } from "./staff.js";
const random = () => crypto.randomBytes(24).toString("base64url");
const problem = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const text = (v, max = 200, required = true) => {
  if (
    typeof v !== "string" ||
    v.length > max ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v) ||
    (required && !v.trim())
  )
    problem(400, "Enter a valid text value within the displayed limit.");
  return v.trim();
};
const stamp = (v) => {
  if (
    typeof v !== "number" ||
    !Number.isSafeInteger(v) ||
    v < 0 ||
    v > 8640000000000000
  )
    problem(400, "Enter a valid date and time.");
  return v;
};
const choice = (v, options) => {
  if (!options.includes(v)) problem(400, "Invalid option.");
  return v;
};
const object = (v) => {
  if (!v || typeof v !== "object" || Array.isArray(v))
    problem(400, "Expected an object.");
  return v;
};
const keys = (v, allowed) => {
  object(v);
  if (Object.keys(v).some((k) => !allowed.includes(k)))
    problem(400, "Unexpected field.");
};
export const validateDestination = (value, config) => {
  if (typeof value === "string" && /[\x00-\x20\x7f]/.test(value))
    problem(
      400,
      "Destination URLs cannot contain whitespace or control characters.",
    );
  const s = text(value, 2048);
  if (/[\s\\]/.test(s) || /%0[ad]/i.test(s))
    problem(400, "Invalid destination URL.");
  const origin = new URL(config.qrBaseUrl || config.publicUrl).origin;
  if (s.startsWith("/")) {
    if (
      !/^\/(?:register\/[A-Za-z0-9_-]{32}|guides(?:\/[a-z0-9-]+)?|letterhead|qr-codes|#tools)$/.test(
        s,
      )
    )
      problem(400, "This internal route is not approved.");
    return origin + s;
  }
  // Plain HTTP is permitted only for an approved same-origin route in local
  // development. Stored absolute internal URLs must pass the resolver too.
  if (new URL(origin).protocol === "http:" && s.startsWith(origin + "/"))
    return validateDestination(s.slice(origin.length), config);
  let url;
  try {
    url = new URL(s);
  } catch {
    problem(400, "Enter a valid HTTPS URL.");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hash.length > 500
  )
    problem(
      400,
      "Use an approved HTTPS URL without credentials or a custom port.",
    );
  const hosts = [
    new URL(config.publicUrl).hostname,
    new URL(origin).hostname,
    ...(config.qrAllowedHosts || []),
  ];
  if (
    !hosts.includes(url.hostname) ||
    url.hostname.endsWith(".") ||
    !/^[a-z0-9.-]+$/.test(url.hostname)
  )
    problem(400, "This destination host has not been approved by ICT.");
  if (
    url.origin === origin &&
    (url.pathname.startsWith("/q/") || url.pathname.startsWith("/api/"))
  )
    problem(400, "Resolvers and API endpoints cannot be destinations.");
  return url.href;
};
export function createCentre({
  config,
  store,
  now,
  currentSession,
  readJson,
  send,
  fail,
  originOk,
  clientIp,
}) {
  const { db } = store;
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const hash = (v) =>
    crypto
      .createHmac(
        "sha256",
        config.secret || "dev-only-secret-do-not-use-in-production",
      )
      .update(v)
      .digest("hex");
  const tx = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const audit = (actor, action, row, details = {}) =>
    run(
      "INSERT INTO centre_audit VALUES(?,?,?,?,?,?,?)",
      random(),
      actor,
      action,
      row.id,
      row.department_id,
      JSON.stringify(details),
      now(),
    );
  const memberships = (email) =>
    all(
      "SELECT m.*,d.name FROM department_memberships m JOIN departments d ON d.id=m.department_id WHERE email=?",
      email,
    );
  const isDemo = (s) =>
    !s || s.email === config.demo?.email || s.email === "demo@pdfdock.test";
  const actor = (req) => {
    const s = currentSession(req);
    if (isDemo(s))
      problem(401, "Sign in with a staff account to use the QR Centre.");
    return s.email;
  };
  const permission = (email, department, write = false) => {
    const rows = memberships(email);
    if (
      !rows.some(
        (m) =>
          m.role === "ict_admin" ||
          (m.department_id === department && m.role !== "member"),
      )
    )
      problem(403, "Your department permissions do not allow this action.");
  };
  const scoped = (kind, id, email, write = false) => {
    const row = get(
      `SELECT * FROM ${kind === "meetings" ? "meetings" : "qr_codes"} WHERE id=?`,
      id,
    );
    if (!row) problem(404, "Record not found.");
    permission(email, row.department_id, write);
    const scope = memberships(email);
    if (
      scope.some((m) => m.role === "ict_admin") &&
      !scope.some(
        (m) => m.department_id === row.department_id && m.role !== "member",
      )
    )
      audit(email, "ict.cross_department_access", row);
    return row;
  };
  const visits = (kind, id) =>
    Number(
      get(
        "SELECT COALESCE(SUM(count),0) n FROM centre_visits WHERE kind=? AND object_id=?",
        kind,
        id,
      ).n,
    );
  const recordVisit = (kind, id) => {
    try {
      run(
        "INSERT INTO centre_visits VALUES(?,?,?,1) ON CONFLICT(kind,object_id,day) DO UPDATE SET count=count+1",
        kind,
        id,
        new Date(now()).toISOString().slice(0, 10),
      );
    } catch {
      console.error("[qr-centre] optional visit metric failed");
    }
  };
  const base = (config.qrBaseUrl || config.publicUrl).replace(/\/$/, "");
  const meetingView = (row, privateView = false) => {
    const { pin_hash, token, creator, ...safe } = row;
    const result = {
      ...safe,
      fields: JSON.parse(row.fields),
      department: get(
        "SELECT name FROM departments WHERE id=?",
        row.department_id,
      ).name,
      registration_url: `${base}/register/${token}`,
      requires_pin: !!pin_hash,
      registration_state:
        row.status !== "open"
          ? row.status
          : now() < row.opens_at
            ? "not-yet-open"
            : now() >= row.closes_at
              ? "ended"
              : "open",
      privacy_notice: `Registration is collected for this meeting by ${get("SELECT name FROM departments WHERE id=?", row.department_id).name}. Authorized departmental staff can access and export it. Contact ${config.qrPrivacyContact || "emmanuel.osiakwan@fc.gov.gh"} about access and retention. ${config.qrRetentionDays ? `Participant details are removed after ${config.qrRetentionDays} days following the meeting.` : "Retention follows the organizing department’s approved policy."}`,
    };
    if (privateView)
      Object.assign(result, {
        creator,
        visits: visits("meeting", row.id),
        registrations: Number(
          get("SELECT COUNT(*) n FROM registrations WHERE meeting_id=?", row.id)
            .n,
        ),
        verified_checkins: Number(
          get(
            "SELECT COUNT(*) n FROM registrations WHERE meeting_id=? AND attendance='verified'",
            row.id,
          ).n,
        ),
      });
    if (privateView) {
      result.breakdowns = {};
      for (const key of ["department", "region", "district"])
        if (JSON.parse(row.fields).some((f) => f.key === key))
          result.breakdowns[key] = all(
            "SELECT json_extract(values_json,?) label,COUNT(*) count FROM registrations WHERE meeting_id=? GROUP BY label ORDER BY count DESC LIMIT 50",
            "$." + key,
            row.id,
          );
    }
    return result;
  };
  const qrView = (row) => ({
    ...row,
    short_url: `${base}/q/${row.slug}`,
    visits: visits("qr", row.id),
    state:
      row.status === "active" && row.expires_at && row.expires_at <= now()
        ? "expired"
        : row.status,
  });
  const fields = (value) => {
    if (!Array.isArray(value) || !value.length || value.length > 15)
      problem(400, "Choose between 1 and 15 registration fields.");
    const used = new Set();
    return value.map((f) => {
      keys(f, ["key", "label", "type", "required", "options"]);
      if (
        typeof f.key !== "string" ||
        !/^[a-z][a-z0-9_]{0,39}$/.test(f.key) ||
        used.has(f.key) ||
        ["__proto__", "constructor", "prototype"].includes(f.key)
      )
        problem(400, "Field keys must be unique, stable identifiers.");
      used.add(f.key);
      const type = choice(f.type, ["text", "select", "email", "tel"]);
      if (typeof f.required !== "boolean")
        problem(400, "Choose whether each field is required.");
      const options =
        type === "select"
          ? Array.isArray(f.options) &&
            f.options.length > 0 &&
            f.options.length <= 40
            ? f.options.map((o) => text(o, 100))
            : problem(400, "Select fields need 1–40 options.")
          : [];
      return {
        key: f.key,
        label: text(f.label, 80),
        type,
        required: f.required,
        options,
      };
    });
  };
  const meetingData = (body, old) => {
    keys(body, [
      "department_id",
      "title",
      "description",
      "venue",
      "starts_at",
      "ends_at",
      "opens_at",
      "closes_at",
      "audience",
      "mode",
      "pin",
      "status",
      "fields",
    ]);
    const v = { ...(old || {}), ...body };
    const result = {
      title: text(v.title, 180),
      description: text(v.description ?? "", 2000, false),
      venue: text(v.venue, 250),
      starts_at: stamp(v.starts_at),
      ends_at: stamp(v.ends_at),
      opens_at: stamp(v.opens_at),
      closes_at: stamp(v.closes_at),
      audience: choice(v.audience, ["staff", "guests"]),
      mode: choice(v.mode, ["registration", "checkin"]),
      status: choice(v.status ?? "open", ["open", "closed", "archived"]),
      fields:
        body.fields === undefined && old
          ? old.fields
          : JSON.stringify(fields(v.fields)),
    };
    if (
      result.ends_at <= result.starts_at ||
      result.closes_at <= result.opens_at
    )
      problem(400, "End times must be after start times.");
    if (old && v.department_id !== old.department_id)
      problem(400, "Meeting department cannot change.");
    if (body.pin !== undefined) {
      if (body.pin !== "" && !/^\d{4,8}$/.test(body.pin))
        problem(400, "Use a PIN of 4–8 digits.");
      result.pin_hash = body.pin ? hash(body.pin) : null;
    } else result.pin_hash = old?.pin_hash || null;
    if (
      result.mode === "checkin" &&
      result.audience === "guests" &&
      !result.pin_hash
    )
      problem(
        400,
        "Guest check-in requires a venue PIN; it still does not verify identity.",
      );
    if (
      old &&
      get("SELECT id FROM registrations WHERE meeting_id=? LIMIT 1", old.id) &&
      ["fields", "audience", "mode"].some((k) => result[k] !== old[k])
    )
      problem(
        409,
        "After submissions, fields, audience and recording mode are locked to preserve history.",
      );
    return result;
  };
  const update = (table, id, v) => {
    const entries = Object.entries(v);
    run(
      `UPDATE ${table} SET ${entries.map(([k]) => `${k}=?`).join(",")} WHERE id=?`,
      ...entries.map(([, v]) => v),
      id,
    );
  };
  const rates = new Map();
  const limited = (req, resolver) => {
    const t = now(),
      key = (resolver ? "resolve:" : "submit:") + clientIp(req),
      window = resolver ? 60000 : 3600000,
      max = resolver
        ? (config.qrResolverPerMinute ?? 600)
        : (config.qrSubmissionsPerHour ?? 1200);
    for (const [k, v] of rates) if (v.until <= t) rates.delete(k);
    if (!rates.has(key)) {
      if (rates.size >= 10000) problem(429, "Please try again later.");
      rates.set(key, { n: 0, until: t + window });
    }
    if (++rates.get(key).n > max)
      problem(429, "Too many requests. Please try again later.");
  };
  const safePage = (res, status, message) => {
    res.writeHead(status, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    });
    res.end(
      `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>FC PDFDock — QR link</title><body style="font:18px system-ui;max-width:40rem;margin:10vh auto;padding:24px;color:#163322"><h1>Forestry Commission · PDFDock</h1><p>${message}</p><a href="/qr-codes">Open QR Code Centre</a></body></html>`,
    );
  };
  return async (req, res, url) => {
    const p = url.pathname;
    if (!(p.startsWith("/api/centre") || p.startsWith("/q/"))) return false;
    try {
      if (!["GET", "HEAD"].includes(req.method) && !originOk(req))
        problem(403, "Request blocked.");
      if (p.startsWith("/q/")) {
        if (!["GET", "HEAD"].includes(req.method))
          problem(405, "Method not allowed.");
        limited(req, true);
        const row = get("SELECT * FROM qr_codes WHERE slug=?", p.slice(3));
        if (!row) {
          safePage(res, 404, "This QR link was not found.");
          return true;
        }
        if (
          row.status !== "active" ||
          (row.expires_at && row.expires_at <= now())
        ) {
          safePage(
            res,
            410,
            "This QR link is inactive or has expired. Contact the organizing department.",
          );
          return true;
        }
        // Revalidate policy on resolution; removing a host revokes old links too.
        let destination;
        try {
          destination = validateDestination(row.destination, config);
        } catch {
          safePage(res, 410, "This destination is awaiting ICT approval.");
          return true;
        }
        if (req.method === "GET") recordVisit("qr", row.id);
        res.writeHead(302, {
          Location: destination,
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        });
        res.end();
        return true;
      }
      const publicMatch = p.match(
        /^\/api\/centre\/public\/meetings\/([A-Za-z0-9_-]{32})(?:\/(registrations|visit))?$/,
      );
      if (publicMatch) {
        const row = get("SELECT * FROM meetings WHERE token=?", publicMatch[1]);
        if (!row) problem(404, "Meeting not found.");
        if (req.method === "GET" && !publicMatch[2]) {
          send(res, 200, meetingView(row));
          return true;
        }
        if (req.method !== "POST") problem(405, "Method not allowed.");
        limited(req, publicMatch[2] === "visit");
        if (publicMatch[2] === "visit") {
          recordVisit("meeting", row.id);
          send(res, 200, { ok: true });
          return true;
        }
        if (publicMatch[2] !== "registrations") problem(404, "Not found.");
        const body = await readJson(req);
        keys(body, ["values", "idempotency_key", "pin"]);
        object(body.values);
        const session = currentSession(req);
        const staff = !isDemo(session) && !validateStaffEmail(session.email, config.emailDomain || "fc.gov.gh") ? session.email : null;
        if (row.audience === "staff" && !staff)
          problem(401, "Sign in with your official staff email to register.");
        if (!/^[A-Za-z0-9_-]{16,80}$/.test(body.idempotency_key || ""))
          problem(400, "A valid submission key is required.");
        const schema = JSON.parse(row.fields),
          values = {};
        keys(
          body.values,
          schema.map((f) => f.key),
        );
        for (const f of schema) {
          const value = text(body.values[f.key] ?? "", 500, f.required);
          if (
            value &&
            ((f.type === "email" &&
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) ||
              (f.type === "tel" && !/^[+0-9() .-]{5,40}$/.test(value)) ||
              (f.type === "select" && !f.options.includes(value)))
          )
            problem(400, `Enter a valid ${f.label}.`);
          values[f.key] = value;
        }
        const dedup = staff
          ? hash("staff:" + staff)
          : hash("guest:" + body.idempotency_key);
        const result = tx(() => {
          const fresh = get("SELECT * FROM meetings WHERE id=?", row.id);
          if (
            fresh.fields !== row.fields ||
            fresh.audience !== row.audience ||
            fresh.mode !== row.mode
          )
            problem(
              409,
              "The registration form changed. Refresh it and try again.",
            );
          if (
            fresh.status !== "open" ||
            now() < fresh.opens_at ||
            now() >= fresh.closes_at
          )
            problem(
              409,
              "Registration is closed or outside its opening window.",
            );
          if (
            fresh.pin_hash &&
            (typeof body.pin !== "string" ||
              !/^\d{4,8}$/.test(body.pin) ||
              !crypto.timingSafeEqual(
                Buffer.from(hash(body.pin)),
                Buffer.from(fresh.pin_hash),
              ))
          )
            problem(400, "Enter the current venue PIN.");
          const exists = get(
            "SELECT * FROM registrations WHERE meeting_id=? AND (dedup_key=? OR idempotency_key=? OR staff_email=?)",
            row.id,
            dedup,
            body.idempotency_key,
            staff,
          );
          // Do not return anybody else’s row or values, even with a guessed idempotency key.
          if (exists)
            return {
              ok: true,
              duplicate: true,
              message: "This submission has already been recorded.",
            };
          const attendance =
            row.mode === "registration"
              ? "registered"
              : staff
                ? "verified"
                : "unverified";
          run(
            "INSERT INTO registrations VALUES(?,?,?,?,?,?,?,?,?,?)",
            random(),
            row.id,
            staff,
            dedup,
            body.idempotency_key,
            JSON.stringify(values),
            row.fields,
            attendance,
            now(),
            now(),
          );
          return {
            ok: true,
            duplicate: false,
            message:
              attendance === "verified"
                ? "Staff check-in recorded. This verifies account identity, not physical location."
                : "Registration recorded. Thank you.",
          };
        });
        send(res, result.duplicate ? 200 : 201, result);
        return true;
      }
      const email = actor(req);
      if (req.method === "GET" && p === "/api/centre/access") {
        send(res, 200, {
          memberships: memberships(email),
          departments: memberships(email).some((m) => m.role === "ict_admin")
            ? all("SELECT * FROM departments ORDER BY name")
            : memberships(email).map((m) => ({
                id: m.department_id,
                name: m.name,
              })),
          identity: { email, ...namesFromEmail(email) },
        });
        return true;
      }
      const match = p.match(
        /^\/api\/centre\/(meetings|qr-codes)(?:\/([A-Za-z0-9_-]{32}))?(?:\/(registrations|export|close|reopen|archive|analytics|history|audit)(?:\/([A-Za-z0-9_-]{32}))?)?$/,
      );
      if (!match) problem(404, "Not found.");
      const [, kind, id, action, registrationId] = match,
        table = kind === "meetings" ? "meetings" : "qr_codes";
      if (!id && req.method === "GET") {
        const scope = memberships(email),
          ict = scope.some((m) => m.role === "ict_admin"),
          limit = Math.min(
            100,
            Math.max(1, Number(url.searchParams.get("limit")) || 50),
          ),
          offset = Math.max(
            0,
            Math.min(100000, Number(url.searchParams.get("offset")) || 0),
          );
        const search = (url.searchParams.get("search") || "").slice(0, 200),
          department = url.searchParams.get("department") || "",
          status = url.searchParams.get("status") || "",
          date = url.searchParams.get("date") || "";
        const dateSql =
          kind === "meetings"
            ? " AND (?='' OR strftime('%Y-%m-%d',starts_at/1000,'unixepoch')=?)"
            : "";
        const args = [
          ict ? 1 : 0,
          email,
          search,
          search,
          department,
          department,
          status,
          status,
        ];
        if (kind === "meetings") args.push(date, date);
        const rows = all(
          `SELECT * FROM ${table} WHERE (?=1 OR department_id IN (SELECT department_id FROM department_memberships WHERE email=? AND role!='member')) AND (?='' OR instr(lower(title),lower(?))>0) AND (?='' OR department_id=?) AND (?='' OR status=?)${dateSql} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
          ...args,
          limit,
          offset,
        );
        if (ict)
          audit(
            email,
            "ict.list",
            { id: kind, department_id: "organization" },
            { count: rows.length },
          );
        send(res, 200, {
          items: rows.map((r) =>
            kind === "meetings" ? meetingView(r, true) : qrView(r),
          ),
          limit,
          offset,
        });
        return true;
      }
      if (!id && req.method === "POST") {
        const body = object(await readJson(req));
        permission(email, body.department_id, true);
        const t = now(),
          newId = random();
        if (kind === "meetings") {
          const data = meetingData(body);
          tx(() => {
            run(
              "INSERT INTO meetings VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
              newId,
              body.department_id,
              email,
              random(),
              data.title,
              data.description,
              data.venue,
              data.starts_at,
              data.ends_at,
              data.opens_at,
              data.closes_at,
              data.audience,
              data.mode,
              data.pin_hash,
              data.status,
              data.fields,
              t,
              t,
            );
            audit(email, "meeting.create", {
              id: newId,
              department_id: body.department_id,
            });
          });
        } else {
          keys(body, [
            "department_id",
            "title",
            "description",
            "destination",
            "expires_at",
            "status",
          ]);
          const destination = validateDestination(body.destination, config),
            expiry = body.expires_at == null ? null : stamp(body.expires_at);
          tx(() => {
            run(
              "INSERT INTO qr_codes VALUES(?,?,?,?,?,?,?,?,?,?,?)",
              newId,
              body.department_id,
              email,
              random(),
              text(body.title, 180),
              text(body.description ?? "", 2000, false),
              destination,
              choice(body.status ?? "active", ["active", "disabled"]),
              expiry,
              t,
              t,
            );
            audit(
              email,
              "qr.create",
              { id: newId, department_id: body.department_id },
              { destination },
            );
          });
        }
        const row = scoped(kind, newId, email);
        send(
          res,
          201,
          kind === "meetings" ? meetingView(row, true) : qrView(row),
        );
        return true;
      }
      if (!id) problem(405, "Method not allowed.");
      const row = scoped(kind, id, email, req.method !== "GET");
      if (req.method === "GET" && !action) {
        send(
          res,
          200,
          kind === "meetings" ? meetingView(row, true) : qrView(row),
        );
        return true;
      }
      if (req.method === "GET" && action === "audit") {
        send(res, 200, {
          items: all(
            "SELECT actor,action,details,created_at FROM centre_audit WHERE object_id=? ORDER BY created_at DESC LIMIT 200",
            id,
          ),
        });
        return true;
      }
      if (
        kind === "meetings" &&
        ["registrations", "export"].includes(action) &&
        req.method === "GET"
      ) {
        const limit =
            action === "export"
              ? 10001
              : Math.min(
                  100,
                  Math.max(1, Number(url.searchParams.get("limit")) || 50),
                ),
          offset =
            action === "export"
              ? 0
              : Math.max(
                  0,
                  Math.min(100000, Number(url.searchParams.get("offset")) || 0),
                );
        const attendance = url.searchParams.get("attendance") || "",
          search = (url.searchParams.get("search") || "").slice(0, 200);
        const rows = all(
          "SELECT id,values_json,attendance,created_at,updated_at FROM registrations WHERE meeting_id=? AND (?='' OR attendance=?) AND (?='' OR instr(lower(values_json),lower(?))>0) ORDER BY created_at,id LIMIT ? OFFSET ?",
          id,
          attendance,
          attendance,
          search,
          search,
          limit,
          offset,
        );
        if (action === "export" && rows.length > 10000)
          problem(
            413,
            "Export exceeds 10,000 rows. Filter the registration table and export again.",
          );
        if (action === "export")
          audit(email, "meeting.export", row, { rows: rows.length });
        send(res, 200, {
          meeting: meetingView(row, true),
          items: rows.map(({ values_json, ...r }) => ({
            ...r,
            values: JSON.parse(values_json),
          })),
          limit,
          offset,
        });
        return true;
      }
      if (
        kind === "meetings" &&
        action === "registrations" &&
        registrationId &&
        req.method === "PATCH"
      ) {
        const body = await readJson(req);
        keys(body, ["attendance", "reason"]);
        const attendance = choice(body.attendance, [
            "registered",
            "verified",
            "unverified",
          ]),
          reason = text(body.reason, 500);
        const registration = get(
          "SELECT * FROM registrations WHERE id=? AND meeting_id=?",
          registrationId,
          id,
        );
        if (!registration) problem(404, "Registration not found.");
        tx(() => {
          run(
            "UPDATE registrations SET attendance=?,updated_at=? WHERE id=?",
            attendance,
            now(),
            registrationId,
          );
          audit(email, "registration.correct", row, {
            registration_id: registrationId,
            previous: registration.attendance,
            attendance,
            reason,
          });
        });
        send(res, 200, { ok: true });
        return true;
      }
      if (
        kind === "qr-codes" &&
        req.method === "GET" &&
        ["analytics", "history"].includes(action)
      ) {
        send(
          res,
          200,
          action === "analytics"
            ? {
                visits: visits("qr", id),
                days: all(
                  "SELECT day,count FROM centre_visits WHERE kind='qr' AND object_id=? ORDER BY day DESC LIMIT 90",
                  id,
                ),
              }
            : {
                items: all(
                  "SELECT actor,previous,destination,created_at FROM qr_destination_history WHERE code_id=? ORDER BY created_at DESC LIMIT 200",
                  id,
                ),
              },
        );
        return true;
      }
      if (
        kind === "meetings" &&
        req.method === "POST" &&
        ["close", "reopen", "archive"].includes(action)
      ) {
        if (row.status === "archived" && action !== "archive")
          problem(409, "Archived meetings cannot be reopened.");
        tx(() => {
          update(table, id, {
            status:
              action === "close"
                ? "closed"
                : action === "archive"
                  ? "archived"
                  : "open",
            updated_at: now(),
          });
          audit(email, "meeting." + action, row);
        });
        send(res, 200, meetingView(scoped(kind, id, email), true));
        return true;
      }
      if (req.method === "PATCH" && !action) {
        const body = await readJson(req);
        if (row.status === "archived")
          problem(409, "Archived records cannot be edited.");
        if (kind === "meetings") {
          const data = meetingData(body, row);
          tx(() => {
            update(table, id, { ...data, updated_at: now() });
            audit(email, "meeting.update", row, {
              changes: Object.keys(body).filter((k) => k !== "pin"),
            });
          });
        } else {
          keys(body, [
            "title",
            "description",
            "destination",
            "expires_at",
            "status",
          ]);
          const data = { updated_at: now() };
          if (body.title !== undefined) data.title = text(body.title, 180);
          if (body.description !== undefined)
            data.description = text(body.description, 2000, false);
          if (body.destination !== undefined)
            data.destination = validateDestination(body.destination, config);
          if (body.expires_at !== undefined)
            data.expires_at =
              body.expires_at === null ? null : stamp(body.expires_at);
          if (body.status !== undefined)
            data.status = choice(body.status, [
              "active",
              "disabled",
              "archived",
            ]);
          tx(() => {
            update(table, id, data);
            if (data.destination && data.destination !== row.destination)
              run(
                "INSERT INTO qr_destination_history VALUES(?,?,?,?,?,?)",
                random(),
                id,
                email,
                row.destination,
                data.destination,
                now(),
              );
            audit(email, "qr.update", row, {
              ...data,
              previous_destination: row.destination,
            });
          });
        }
        const updated = scoped(kind, id, email);
        send(
          res,
          200,
          kind === "meetings" ? meetingView(updated, true) : qrView(updated),
        );
        return true;
      }
      problem(405, "Method not allowed.");
    } catch (e) {
      if (p.startsWith("/q/"))
        safePage(
          res,
          e.status || 503,
          e.status === 429
            ? "Too many visits from this network. Please try again shortly."
            : "This QR link is temporarily unavailable. Please try again.",
        );
      else
        fail(
          res,
          e.status || 500,
          e.status ? "centre_request" : "server_error",
          e.status ? e.message : "The QR Centre is temporarily unavailable.",
        );
      if (!e.status)
        console.error("[qr-centre] request failed:", e.code || e.name);
    }
    return true;
  };
}
