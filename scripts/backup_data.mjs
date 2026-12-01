#!/usr/bin/env node
// Consistent backup of the SQLite database and uploaded media; safe while the server runs.
//
// Usage: node scripts/backup_data.mjs <target-dir> [--keep <count>]
// Reads DATABASE_PATH and MEDIA_UPLOAD_DIR like the server does.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const BACKUP_NAME = /^\d{8}T\d{6}Z$/;

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [target, ...rest] = process.argv.slice(2);
if (!target) {
  fail("Usage: node scripts/backup_data.mjs <target-dir> [--keep <count>]");
}
const keepIndex = rest.indexOf("--keep");
const keep = keepIndex >= 0 ? Number(rest[keepIndex + 1]) : null;
if (keep !== null && (!Number.isInteger(keep) || keep < 1)) {
  fail("--keep needs a positive integer");
}

const databasePath = path.resolve(process.env.DATABASE_PATH ?? "./data/runtime/party.db");
const uploadDir = path.resolve(process.env.MEDIA_UPLOAD_DIR ?? "./data/runtime/uploads");
if (!fs.existsSync(databasePath)) {
  fail(`Database not found: ${databasePath}`);
}

const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
const destination = path.resolve(target, stamp);
fs.mkdirSync(destination, { recursive: true, mode: 0o700 });

const copyPath = path.join(destination, "party.db");
const source = new DatabaseSync(databasePath);
source.prepare("VACUUM INTO ?").run(copyPath);
source.close();

const copy = new DatabaseSync(copyPath, { readOnly: true });
const check = copy.prepare("PRAGMA integrity_check").get();
copy.close();
if (check?.integrity_check !== "ok") {
  fail(`Integrity check failed for ${copyPath}`);
}

if (fs.existsSync(uploadDir)) {
  fs.cpSync(uploadDir, path.join(destination, "uploads"), { recursive: true });
}

// Only directories this script named are ever pruned.
if (keep !== null) {
  const old = fs
    .readdirSync(path.resolve(target), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && BACKUP_NAME.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .slice(0, -keep);
  for (const name of old) {
    fs.rmSync(path.resolve(target, name), { recursive: true, force: true });
  }
}

console.log(`Backup written to ${destination}`);
