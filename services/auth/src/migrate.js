// Run against staging first. Adds QR Centre and signing tables/indexes without replacing existing data.
import { config } from "./config.js";
import { openDb } from "./db.js";
const store = openDb(config.dbFile);
console.log(
  "QR Centre schema version:",
  store.db.prepare("SELECT MAX(version) version FROM centre_migrations").get()
    .version,
);
console.log("Signing tables ready:", store.db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name LIKE 'signing_%'").get().n);
store.db.close();
