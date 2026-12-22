import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDb } from "../src/db.js";
import { createApp } from "../src/app.js";
import { validateDestination } from "../src/centre.js";
const clock = Date.parse("2026-12-09T10:00:00Z");
const config = {
  publicUrl: "https://pdfdock.test",
  secret: "s".repeat(40),
  cookieName: "pdfdock_session",
  sessionDays: 30,
  allowlistFile: "",
  emailDomain: "fc.gov.gh",
  trustProxy: false,
  qrAllowedHosts: ["fc.gov.gh", "example.com"],
  requestsPerIpPerHour: 10000,
};
async function setup(overrides = {}, file = ":memory:") {
  const store = openDb(file),
    { db, q } = store;
  for (const d of ["a", "b"])
    db.prepare("INSERT OR IGNORE INTO departments VALUES(?,?)").run(
      d,
      "Department " + d,
    );
  const cookies = {};
  for (const [name, dept, role] of [
    ["organizer", "a", "organizer"],
    ["other", "b", "department_admin"],
    ["member", "a", "member"],
    ["ict", "a", "ict_admin"],
    ["attendee", "b", "member"],
    ["demo", "a", "organizer"],
  ]) {
    const email = name + ".test@fc.gov.gh";
    q.insertUser.run(email, clock);
    db.prepare(
      "INSERT OR REPLACE INTO department_memberships VALUES(?,?,?)",
    ).run(email, dept, role);
    const token = crypto.randomBytes(32).toString("base64url");
    q.insertSession.run(
      crypto.createHmac("sha256", config.secret).update(token).digest("hex"),
      email,
      clock + 86400000,
    );
    cookies[name] = "pdfdock_session=" + token;
  }
  const server = http.createServer(
    createApp({
      config: { ...config, ...overrides },
      store,
      mailer: {},
      now: () => clock,
    }),
  );
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const call = async (method, p, body, who = "organizer", extra = {}) => {
    const res = await fetch(base + p, {
      method,
      redirect: "manual",
      headers: {
        Origin: config.publicUrl,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(who ? { Cookie: cookies[who] } : {}),
        ...extra,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const raw = await res.text();
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      data = raw;
    }
    return { status: res.status, data, headers: res.headers };
  };
  return {
    store,
    base,
    call,
    close: async () => {
      await new Promise((r) => server.close(r));
      store.db.close();
    },
  };
}
const field = {
  key: "full_name",
  label: "Full name",
  type: "text",
  required: true,
  options: [],
};
const meeting = (extra = {}) => ({
  department_id: "a",
  title: "Department meeting",
  description: "Instructions",
  venue: "Conference room",
  starts_at: clock + 3600000,
  ends_at: clock + 7200000,
  opens_at: clock - 60000,
  closes_at: clock + 86400000,
  audience: "guests",
  mode: "registration",
  fields: [field],
  ...extra,
});
const publicPath = (m) =>
  "/api/centre/public/meetings/" + m.registration_url.split("/").at(-1);
const submission = (extra = {}) => ({
  values: { full_name: "Test participant" },
  idempotency_key: crypto.randomUUID(),
  ...extra,
});

test("meeting lifecycle, public privacy, scoped reads/exports and concurrent guest idempotency", async () => {
  const s = await setup();
  try {
    const create = await s.call("POST", "/api/centre/meetings", meeting());
    assert.equal(create.status, 201, JSON.stringify(create.data));
    const m = create.data,
      p = publicPath(m);
    assert.match(m.registration_url, /\/register\/[\w-]{32}$/);
    assert.equal(m.registrations, 0);
    const pub = await s.call("GET", p, undefined, null);
    assert.equal(pub.status, 200);
    for (const key of ["creator", "pin_hash", "registrations", "visits"])
      assert.equal(pub.data[key], undefined);
    assert.equal(
      (await s.call("GET", `/api/centre/meetings/${m.id}`, undefined, "other"))
        .status,
      403,
    );
    assert.equal(
      (
        await s.call(
          "GET",
          `/api/centre/meetings/${m.id}/export`,
          undefined,
          "other",
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await s.call(
          "PATCH",
          `/api/centre/meetings/${m.id}`,
          { title: "No" },
          "other",
        )
      ).status,
      403,
    );
    assert.equal(
      (await s.call("POST", "/api/centre/meetings", meeting(), "member"))
        .status,
      403,
    );
    assert.equal(
      (await s.call("POST", "/api/centre/meetings", meeting(), null)).status,
      401,
    );
    const payload = submission();
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        s.call("POST", p + "/registrations", payload, null),
      ),
    );
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    const details = (await s.call("GET", `/api/centre/meetings/${m.id}`)).data;
    assert.equal(details.registrations, 1);
    assert.equal(
      (
        await s.call("PATCH", `/api/centre/meetings/${m.id}`, {
          fields: [{ ...field, label: "New label" }],
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await s.call("PATCH", `/api/centre/meetings/${m.id}`, {
          title: "Changed",
        })
      ).data.registration_url,
      m.registration_url,
    );
    assert.equal(
      (await s.call("POST", `/api/centre/meetings/${m.id}/close`, {})).status,
      200,
    );
    assert.equal(
      (await s.call("POST", p + "/registrations", submission(), null)).status,
      409,
    );
    await s.call("POST", `/api/centre/meetings/${m.id}/reopen`, {});
    assert.equal(
      (await s.call("POST", p + "/registrations", submission(), null)).status,
      201,
    );
    const exported = await s.call("GET", `/api/centre/meetings/${m.id}/export`);
    assert.equal(exported.data.items.length, 2);
    assert.equal(exported.data.items[0].staff_email, undefined);
    assert.equal(exported.data.items[0].idempotency_key, undefined);
    const reg = exported.data.items[0];
    assert.equal(
      (
        await s.call(
          "PATCH",
          `/api/centre/meetings/${m.id}/registrations/${reg.id}`,
          { attendance: "verified", reason: "Organizer checked attendance" },
        )
      ).status,
      200,
    );
    assert.equal(
      (await s.call("GET", `/api/centre/meetings/${m.id}`)).data
        .verified_checkins,
      1,
    );
    const logs = (await s.call("GET", `/api/centre/meetings/${m.id}/audit`))
      .data.items;
    assert.ok(logs.some((l) => l.action === "registration.correct"));
    assert.ok(logs.some((l) => l.action === "meeting.export"));
    await s.call("POST", `/api/centre/meetings/${m.id}/archive`, {});
    assert.equal(
      (await s.call("POST", `/api/centre/meetings/${m.id}/reopen`, {})).status,
      409,
    );
  } finally {
    await s.close();
  }
});
test("staff identity, duplicate prevention, PIN, windows, schema validation and demo denial", async () => {
  const s = await setup({
    demo: { email: "demo.test@fc.gov.gh", code: "123456" },
  });
  try {
    const m = (
        await s.call(
          "POST",
          "/api/centre/meetings",
          meeting({ audience: "staff", mode: "checkin", pin: "1234" }),
        )
      ).data,
      p = publicPath(m);
    assert.equal(
      (
        await s.call(
          "POST",
          p + "/registrations",
          submission({ pin: "1234" }),
          null,
        )
      ).status,
      401,
    );
    assert.equal(
      (
        await s.call(
          "POST",
          p + "/registrations",
          submission({ pin: "9999" }),
          "attendee",
        )
      ).status,
      400,
    );
    const r = await Promise.all(
      Array.from({ length: 6 }, () =>
        s.call(
          "POST",
          p + "/registrations",
          submission({ pin: "1234" }),
          "attendee",
        ),
      ),
    );
    assert.equal(r.filter((r) => r.status === 201).length, 1);
    assert.equal(
      (await s.call("GET", `/api/centre/meetings/${m.id}`)).data
        .verified_checkins,
      1,
    );
    for (const values of [
      {},
      { full_name: "x".repeat(501) },
      { full_name: "Test", extra: "Unexpected" },
      { full_name: 42 },
    ])
      assert.equal(
        (
          await s.call(
            "POST",
            p + "/registrations",
            submission({ values, pin: "1234" }),
            "member",
          )
        ).status,
        400,
      );
    assert.equal(
      (await s.call("POST", "/api/centre/meetings", meeting(), "demo")).status,
      401,
    );
    assert.equal(
      (await s.call("GET", "/api/centre/meetings", undefined, "demo")).status,
      401,
    );
    const future = (
      await s.call(
        "POST",
        "/api/centre/meetings",
        meeting({ opens_at: clock + 10000 }),
      )
    ).data;
    assert.equal(
      (
        await s.call(
          "POST",
          publicPath(future) + "/registrations",
          submission(),
          null,
        )
      ).status,
      409,
    );
    const select = (
      await s.call(
        "POST",
        "/api/centre/meetings",
        meeting({
          fields: [{ ...field, type: "select", options: ["Approved"] }],
        }),
      )
    ).data;
    assert.equal(
      (
        await s.call(
          "POST",
          publicPath(select) + "/registrations",
          submission(),
          null,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await s.call(
          "POST",
          "/api/centre/meetings",
          meeting({ creator: "forged" }),
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await s.call("POST", "/api/centre/meetings", meeting(), "organizer", {
          Origin: "https://evil.test",
        })
      ).status,
      403,
    );
  } finally {
    await s.close();
  }
});
test("dynamic redirects keep slug, no cache, policy, history, analytics, disable/expiry and isolation", async () => {
  const s = await setup();
  try {
    const created = await s.call("POST", "/api/centre/qr-codes", {
      department_id: "a",
      title: "Official report",
      destination: "https://example.com/a",
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const q = created.data,
      p = "/q/" + q.slug;
    let result = await s.call("GET", p, undefined, null);
    assert.equal(result.status, 302);
    assert.equal(result.headers.get("location"), "https://example.com/a");
    assert.equal(result.headers.get("cache-control"), "no-store");
    assert.equal((await s.call("HEAD", p, undefined, null)).status, 302);
    const updated = await s.call("PATCH", "/api/centre/qr-codes/" + q.id, {
      destination: "https://example.com/b",
    });
    assert.equal(updated.data.slug, q.slug);
    result = await s.call("GET", p, undefined, null);
    assert.equal(result.headers.get("location"), "https://example.com/b");
    const history = (
      await s.call("GET", `/api/centre/qr-codes/${q.id}/history`)
    ).data.items;
    assert.equal(history.length, 1);
    assert.equal(history[0].previous, "https://example.com/a");
    assert.equal(history[0].actor, "organizer.test@fc.gov.gh");
    assert.equal(
      (await s.call("GET", `/api/centre/qr-codes/${q.id}/analytics`)).data
        .visits,
      2,
    );
    for (const suffix of ["", "/analytics", "/history"])
      assert.equal(
        (
          await s.call(
            "GET",
            `/api/centre/qr-codes/${q.id}${suffix}`,
            undefined,
            "other",
          )
        ).status,
        403,
      );
    assert.equal(
      (
        await s.call(
          "PATCH",
          `/api/centre/qr-codes/${q.id}`,
          { destination: "https://example.com/c" },
          "other",
        )
      ).status,
      403,
    );
    await s.call("PATCH", `/api/centre/qr-codes/${q.id}`, {
      status: "disabled",
    });
    assert.equal((await s.call("GET", p, undefined, null)).status, 410);
    await s.call("PATCH", `/api/centre/qr-codes/${q.id}`, {
      status: "active",
      expires_at: clock - 1,
    });
    assert.equal((await s.call("GET", p, undefined, null)).status, 410);
    await s.call("PATCH", `/api/centre/qr-codes/${q.id}`, {
      expires_at: null,
      status: "archived",
    });
    assert.equal((await s.call("GET", p, undefined, null)).status, 410);
    assert.equal(
      (
        await s.call("PATCH", `/api/centre/qr-codes/${q.id}`, {
          status: "active",
        })
      ).status,
      409,
    );
    assert.equal(
      (await s.call("GET", "/q/unknown", undefined, null)).status,
      404,
    );
  } finally {
    await s.close();
  }
});
test("destination parser rejects crafted and unapproved destinations", () => {
  for (const value of [
    "javascript:alert(1)",
    "http://example.com",
    "https://example.com.evil.test",
    "https://example.com@evil.test",
    "https://example.com:8443",
    "https://example.com./",
    "https://example.com\\@evil.test",
    "//evil.test",
    "/q/abc",
    "/api/auth/me",
    "https://example.com/%0d%0aLocation:evil",
    "https://127.0.0.1",
  ])
    assert.throws(() => validateDestination(value, config), undefined, value);
  assert.equal(
    validateDestination("/guides", config),
    "https://pdfdock.test/guides",
  );
  assert.equal(
    validateDestination("https://example.com/report", config),
    "https://example.com/report",
  );
});
test("rate limits and analytics failure leave valid redirects independent of metrics", async () => {
  const s = await setup({ qrSubmissionsPerHour: 2, qrResolverPerMinute: 3 });
  try {
    const m = (await s.call("POST", "/api/centre/meetings", meeting())).data,
      p = publicPath(m);
    await s.call("POST", p + "/registrations", submission(), null);
    await s.call("POST", p + "/registrations", submission(), null);
    assert.equal(
      (await s.call("POST", p + "/registrations", submission(), null)).status,
      429,
    );
    const q = (
      await s.call("POST", "/api/centre/qr-codes", {
        department_id: "a",
        title: "Test",
        destination: "/guides",
      })
    ).data;
    s.store.db.exec("DROP TABLE centre_visits");
    assert.equal(
      (await s.call("GET", "/q/" + q.slug, undefined, null)).status,
      302,
    );
    assert.equal(
      (await s.call("GET", "/q/" + q.slug, undefined, null)).status,
      302,
    );
    await s.call("GET", "/q/" + q.slug, undefined, null);
    assert.equal(
      (await s.call("GET", "/q/" + q.slug, undefined, null)).status,
      429,
    );
  } finally {
    await s.close();
  }
});
test("additive upgrade, repeat migration and persistence after a database restart", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdfdock-centre-")),
    file = path.join(dir, "auth.sqlite");
  let s;
  try {
    // Simulate an older auth-only database, not a second copy of the QR schema.
    const { DatabaseSync } = await import("node:sqlite");
    const legacy = new DatabaseSync(file);
    legacy.exec(
      "CREATE TABLE users(email TEXT PRIMARY KEY,status TEXT NOT NULL DEFAULT 'active',created_at INTEGER NOT NULL);INSERT INTO users VALUES('legacy.test@fc.gov.gh','active',1)",
    );
    legacy.close();
    s = await setup({}, file);
    const m = (await s.call("POST", "/api/centre/meetings", meeting())).data;
    await s.call("POST", publicPath(m) + "/registrations", submission(), null);
    await s.close();
    s = null;
    const reopened = openDb(file);
    assert.ok(reopened.q.getUser.get("legacy.test@fc.gov.gh"));
    assert.equal(
      reopened.db.prepare("SELECT COUNT(*) n FROM registrations").get().n,
      1,
    );
    assert.equal(
      reopened.db.prepare("SELECT token FROM meetings WHERE id=?").get(m.id)
        .token,
      m.registration_url.split("/").at(-1),
    );
    assert.equal(
      reopened.db.prepare("SELECT COUNT(*) n FROM centre_migrations").get().n,
      1,
    );
    reopened.db.close();
  } finally {
    if (s) await s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("collection search and filters apply before pagination across more than fifty records", async () => {
  const s = await setup();
  try {
    for (let i = 0; i < 53; i++) {
      const m = await s.call(
        "POST",
        "/api/centre/meetings",
        meeting({
          title: "Pagination meeting " + String(i).padStart(2, "0"),
          status: i === 52 ? "closed" : "open",
        }),
      );
      assert.equal(m.status, 201);
      const q = await s.call("POST", "/api/centre/qr-codes", {
        department_id: "a",
        title: "Pagination code " + String(i).padStart(2, "0"),
        destination: "/guides",
      });
      assert.equal(q.status, 201);
    }
    assert.equal(
      (await s.call("GET", "/api/centre/meetings?limit=50")).data.items.length,
      50,
    );
    assert.equal(
      (await s.call("GET", "/api/centre/meetings?limit=50&offset=50")).data
        .items.length,
      3,
    );
    assert.equal(
      (await s.call("GET", "/api/centre/meetings?search=meeting%2052&offset=0"))
        .data.items[0].title,
      "Pagination meeting 52",
    );
    assert.equal(
      (
        await s.call(
          "GET",
          "/api/centre/meetings?status=closed&department=a&date=2026-12-09",
        )
      ).data.items.length,
      1,
    );
    assert.equal(
      (await s.call("GET", "/api/centre/meetings?department=b")).data.items
        .length,
      0,
    );
    assert.equal(
      (await s.call("GET", "/api/centre/qr-codes?search=code%2052")).data
        .items[0].title,
      "Pagination code 52",
    );
    assert.equal(
      (await s.call("GET", "/api/centre/qr-codes?search=missing")).data.items
        .length,
      0,
    );
    assert.equal(
      (await s.call("GET", "/api/centre/qr-codes", undefined, "other")).data
        .items.length,
      0,
    );
  } finally {
    await s.close();
  }
});
test("members cannot access management records, body limits are safe and staff uniqueness survives changed dedup hashes", async () => {
  const s = await setup();
  try {
    const m = (
      await s.call(
        "POST",
        "/api/centre/meetings",
        meeting({ audience: "staff" }),
      )
    ).data;
    for (const suffix of ["", "/registrations", "/export", "/audit"])
      assert.equal(
        (
          await s.call(
            "GET",
            "/api/centre/meetings/" + m.id + suffix,
            undefined,
            "member",
          )
        ).status,
        403,
      );
    assert.equal(
      (
        await s.call(
          "POST",
          publicPath(m) + "/registrations",
          submission(),
          "attendee",
        )
      ).status,
      201,
    );
    const row = s.store.db
      .prepare("SELECT * FROM registrations WHERE meeting_id=?")
      .get(m.id);
    assert.throws(
      () =>
        s.store.db
          .prepare("INSERT INTO registrations VALUES(?,?,?,?,?,?,?,?,?,?)")
          .run(
            crypto.randomUUID(),
            m.id,
            row.staff_email,
            "changed-secret-hash",
            crypto.randomUUID(),
            row.values_json,
            row.fields_snapshot,
            row.attendance,
            clock,
            clock,
          ),
      /UNIQUE/,
    );
    assert.equal(
      (
        await s.call(
          "POST",
          "/api/centre/meetings",
          meeting({ description: "x".repeat(18000) }),
        )
      ).status,
      413,
    );
    assert.equal(
      (
        await s.call(
          "POST",
          "/api/centre/meetings",
          meeting({ fields: [{ ...field, key: "constructor" }] }),
        )
      ).status,
      400,
    );
    assert.equal(
      validateDestination("http://localhost:5173/guides", {
        ...config,
        publicUrl: "http://localhost:5173",
      }),
      "http://localhost:5173/guides",
    );
  } finally {
    await s.close();
  }
});

test("a schema edit cannot race a partially uploaded first registration", async () => {
  const s = await setup();
  try {
    const m = (await s.call("POST", "/api/centre/meetings", meeting())).data;
    const payload = JSON.stringify(submission());
    let outgoing;
    const response = new Promise((resolve, reject) => {
      outgoing = http.request(
        new URL(publicPath(m) + "/registrations", s.base),
        {
          method: "POST",
          headers: {
            Origin: config.publicUrl,
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(payload),
          },
        },
        (res) => {
          let raw = "";
          res.on("data", (c) => (raw += c));
          res.on("end", () =>
            resolve({ status: res.statusCode, body: JSON.parse(raw) }),
          );
        },
      );
      outgoing.on("error", reject);
      outgoing.write(payload.slice(0, 10));
    });
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(
      (
        await s.call("PATCH", "/api/centre/meetings/" + m.id, {
          fields: [{ ...field, key: "new_name" }],
        })
      ).status,
      200,
    );
    outgoing.end(payload.slice(10));
    assert.equal((await response).status, 409);
    assert.equal(
      (await s.call("GET", "/api/centre/meetings/" + m.id)).data.registrations,
      0,
    );
    await s.call("POST", "/api/centre/meetings/" + m.id + "/close", {});
    assert.equal(
      (
        await s.call("PATCH", "/api/centre/meetings/" + m.id, {
          title: "Metadata-only correction",
        })
      ).data.status,
      "closed",
    );
  } finally {
    await s.close();
  }
});
