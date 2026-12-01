#!/usr/bin/env node
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const REPO_ROOT = process.cwd();
const DIST_CLIENT = path.join(REPO_ROOT, "dist");
const DIST_SERVER = path.join(REPO_ROOT, "dist-server");

function collectFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(abs, out);
    } else if (entry.isFile() && entry.name !== "release-manifest.json") {
      out.push(abs);
    }
  }
  return out;
}

function sha256File(filePath) {
  const hash = createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function verifyBuildArtifacts() {
  const indexHtml = path.join(DIST_CLIENT, "index.html");
  const serverEntry = path.join(DIST_SERVER, "server", "index.js");
  if (!fs.existsSync(indexHtml)) {
    throw new Error(`Missing client build entrypoint: ${indexHtml}`);
  }
  if (!fs.existsSync(serverEntry)) {
    throw new Error(`Missing server build entrypoint: ${serverEntry}`);
  }

  const allArtifacts = [...collectFiles(DIST_CLIENT), ...collectFiles(DIST_SERVER)];
  const files = allArtifacts.map((abs) => ({
    path: path.relative(REPO_ROOT, abs).replaceAll("\\", "/"),
    size: fs.statSync(abs).size,
    sha256: sha256File(abs),
  }));

  const manifest = {
    generatedAtUtc: new Date().toISOString(),
    artifactCount: files.length,
    files,
  };
  const manifestPath = path.join(DIST_CLIENT, "release-manifest.json");
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return manifest;
}

function runBackupAndRestoreDrill() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "owo-party-drill-"));
  const primaryPath = path.join(tmpDir, "primary.db");
  const backupPath = path.join(tmpDir, "backup.db");
  const restoredPath = path.join(tmpDir, "restored.db");
  try {
    const db = new DatabaseSync(primaryPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec(
      "CREATE TABLE drill_meta (id INTEGER PRIMARY KEY, label TEXT NOT NULL, updated_at TEXT NOT NULL);"
    );
    db.prepare("INSERT INTO drill_meta (id, label, updated_at) VALUES (1, ?, ?)").run(
      "pre-release-snapshot",
      new Date().toISOString()
    );
    db.exec(`VACUUM INTO '${backupPath.replaceAll("'", "''")}';`);
    db.close();

    fs.copyFileSync(backupPath, restoredPath);
    const restoredDb = new DatabaseSync(restoredPath);
    const integrity = restoredDb.prepare("PRAGMA integrity_check;").get();
    const row = restoredDb.prepare("SELECT label FROM drill_meta WHERE id = 1").get();
    restoredDb.close();

    if (!integrity || integrity.integrity_check !== "ok") {
      throw new Error(`SQLite restore integrity check failed: ${JSON.stringify(integrity)}`);
    }
    if (!row || row.label !== "pre-release-snapshot") {
      throw new Error("Restored SQLite snapshot lost drill record.");
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const manifest = verifyBuildArtifacts();
runBackupAndRestoreDrill();
console.log(
  `OK: verified ${manifest.artifactCount} release artifacts -> dist/release-manifest.json & passed SQLite WAL backup/restore drill.`
);
