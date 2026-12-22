// Small admin CLI for the MIS/IT unit. Run inside the container:
//
//   docker compose exec auth node src/admin.js count
//   docker compose exec auth node src/admin.js block   firstname.lastname@fc.gov.gh
//   docker compose exec auth node src/admin.js unblock firstname.lastname@fc.gov.gh
//   docker compose exec auth node src/admin.js delete  firstname.lastname@fc.gov.gh
//
// "block" signs the person out everywhere immediately. Usually not needed
// when someone leaves: closing their mailbox already stops new sign-ins.
// PDFDock keeps no record of who uses which tool, so there is nothing else
// to report.
import crypto from "node:crypto";
import { config } from "./config.js";
import { openDb } from "./db.js";
import { normaliseEmail } from "./staff.js";

const { db, q } = openDb(config.dbFile);
const [cmd, arg] = process.argv.slice(2);

const need = () => {
  const email = normaliseEmail(arg);
  if (!email || !q.getUser.get(email)) {
    console.error(`No account for "${arg ?? ""}".`);
    process.exit(1);
  }
  return email;
};

switch (cmd) {
  case "department": {
    const [id, name] = process.argv.slice(3);
    if (
      !/^[a-z0-9-]{1,60}$/.test(id || "") ||
      !name?.trim() ||
      name.length > 160
    )
      throw new Error('Usage: department <id> "Department name"');
    db.prepare(
      "INSERT INTO departments VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name",
    ).run(id, name.trim());
    console.log("Department saved.");
    break;
  }
  case "grant": {
    const email = need(),
      [department, role] = process.argv.slice(4);
    if (
      !["member", "organizer", "department_admin", "ict_admin"].includes(role)
    )
      throw new Error(
        "Choose member, organizer, department_admin or ict_admin.",
      );
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        "INSERT INTO department_memberships VALUES(?,?,?) ON CONFLICT(email,department_id) DO UPDATE SET role=excluded.role",
      ).run(email, department, role);
      db.prepare("INSERT INTO centre_audit VALUES(?,?,?,?,?,?,?)").run(
        crypto.randomUUID(),
        "admin-cli",
        "membership.grant",
        email,
        department,
        JSON.stringify({ role }),
        Date.now(),
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    console.log("Membership saved.");
    break;
  }
  case "revoke": {
    const email = need(),
      department = process.argv[4];
    db.prepare(
      "DELETE FROM department_memberships WHERE email=? AND department_id=?",
    ).run(email, department);
    db.prepare("INSERT INTO centre_audit VALUES(?,?,?,?,?,?,?)").run(
      crypto.randomUUID(),
      "admin-cli",
      "membership.revoke",
      email,
      department,
      "{}",
      Date.now(),
    );
    console.log("Membership revoked.");
    break;
  }
  case "prune-centre": {
    if (
      !Number.isSafeInteger(config.qrRetentionDays) ||
      config.qrRetentionDays < 1
    )
      throw new Error("Set an approved QR_RETENTION_DAYS first.");
    const result = db
      .prepare(
        "DELETE FROM registrations WHERE meeting_id IN (SELECT id FROM meetings WHERE ends_at < ?)",
      )
      .run(Date.now() - config.qrRetentionDays * 86400000);
    console.log(
      `Removed ${result.changes} expired participant records. Audit records contain no submitted values.`,
    );
    break;
  }
  case "count": {
    const rows = q.listUsers.all();
    console.log(
      `${rows.length} address(es) have signed in; ${rows.filter((u) => u.status !== "active").length} blocked.`,
    );
    break;
  }
  case "block": {
    const email = need();
    q.setStatus.run("disabled", email);
    q.deleteUserSessions.run(email);
    console.log(`Blocked ${email} and signed them out everywhere.`);
    break;
  }
  case "unblock": {
    const email = need();
    q.setStatus.run("active", email);
    console.log(`Unblocked ${email}.`);
    break;
  }
  case "delete": {
    const email = need();
    q.deleteUser.run(email);
    console.log(`Deleted ${email}.`);
    break;
  }
  default:
    console.log(
      "Usage: node src/admin.js count | block/unblock/delete <email> | department <id> <name> | grant <email> <department> <role> | revoke <email> <department> | prune-centre",
    );
    process.exit(cmd ? 1 : 0);
}
