#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = process.cwd();
const probeNetwork = process.argv.includes("--probe-network");

function loadDotEnvMap(envPath) {
  const map = {};
  if (!fs.existsSync(envPath)) {
    return { exists: false, map };
  }
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    map[key] = value;
  }
  return { exists: true, map };
}

function maskValue(raw) {
  if (!raw) return "<empty>";
  return `<set (${raw.length} chars)>`;
}

function checkDirWritable(dirPath) {
  const resolved = path.resolve(REPO_ROOT, dirPath);
  if (!fs.existsSync(resolved)) {
    const parent = path.dirname(resolved);
    if (!fs.existsSync(parent)) {
      return { ok: false, reason: `Parent directory does not exist: ${resolved}` };
    }
    try {
      fs.accessSync(parent, fs.constants.W_OK);
      return { ok: true, resolved, note: "parent writable (dir will be created on boot)" };
    } catch {
      return { ok: false, reason: `Parent directory not writable: ${parent}` };
    }
  }
  try {
    fs.accessSync(resolved, fs.constants.W_OK);
    return { ok: true, resolved, note: "writable" };
  } catch {
    return { ok: false, reason: `Directory not writable: ${resolved}` };
  }
}

async function run() {
  const { exists: envExists, map: fileEnv } = loadDotEnvMap(path.join(REPO_ROOT, ".env"));
  const getVal = (key, fallback = "") => process.env[key] ?? fileEnv[key] ?? fallback;

  let failures = 0;
  let warnings = 0;

  const pass = (label, detail) => console.log(`[PASS] ${label}: ${detail}`);
  const warn = (label, detail) => {
    warnings += 1;
    console.log(`[WARN] ${label}: ${detail}`);
  };
  const fail = (label, detail) => {
    failures += 1;
    console.log(`[FAIL] ${label}: ${detail}`);
  };

  console.log("=== OwO-Birthday-Party Deployment Preflight Check ===");
  if (envExists) {
    pass(".env file", "Found .env (secret values remain masked)");
  } else {
    warn(".env file", ".env not found; inspecting process environment defaults");
  }

  const nodeEnv = getVal("NODE_ENV", "development");
  const requiredKeys = [
    "OIDC_ISSUER_URL",
    "OIDC_CLIENT_ID",
    "OIDC_CLIENT_SECRET",
    "OIDC_REDIRECT_URI",
  ];

  for (const key of requiredKeys) {
    const val = getVal(key);
    const isSensitive = key.includes("SECRET") || key.includes("CLIENT_ID");
    if (!val || val.startsWith("replace_") || val.includes("example.com")) {
      const msg = isSensitive ? maskValue(val) : val || "<empty>";
      if (nodeEnv === "production") {
        fail(key, `Missing or placeholder value in production (${msg})`);
      } else {
        warn(key, `Missing or placeholder value (${msg})`);
      }
    } else {
      pass(key, isSensitive ? maskValue(val) : val);
    }
  }

  const sessionSecret = getVal("SESSION_SECRET");
  if (!sessionSecret || sessionSecret.startsWith("replace_") || sessionSecret.length < 32) {
    const detail = `Length=${sessionSecret.length}, placeholder=${sessionSecret.startsWith("replace_")}`;
    if (nodeEnv === "production") {
      fail("SESSION_SECRET", `Must be >= 32 non-placeholder characters (${detail})`);
    } else {
      warn("SESSION_SECRET", `Weak or ephemeral secret in non-production (${detail})`);
    }
  } else {
    pass("SESSION_SECRET", maskValue(sessionSecret));
  }

  const appBaseUrl = getVal("APP_BASE_URL", "http://127.0.0.1:3000");
  const redirectUri = getVal("OIDC_REDIRECT_URI", "http://127.0.0.1:3000/oidc/callback");
  if (nodeEnv === "production") {
    if (!appBaseUrl.startsWith("https://") || !redirectUri.startsWith("https://")) {
      fail(
        "HTTPS Enforcement",
        "NODE_ENV=production requires https:// for APP_BASE_URL and OIDC_REDIRECT_URI (required by mobile GPS geolocation & lock-screen media controls)."
      );
    } else {
      pass("HTTPS Enforcement", `${appBaseUrl} uses HTTPS`);
    }
  } else {
    if (!appBaseUrl.startsWith("https://")) {
      warn(
        "HTTPS Reminder",
        "Local HTTP mode ok for desktop dev; mobile GPS & background media controls require HTTPS in production."
      );
    } else {
      pass("HTTPS", `${appBaseUrl} uses HTTPS`);
    }
  }

  const dbPath = getVal("DATABASE_PATH", "./data/runtime/party.db");
  const uploadDir = getVal("MEDIA_UPLOAD_DIR", "./data/runtime/uploads");
  const dbDirCheck = checkDirWritable(path.dirname(dbPath));
  if (dbDirCheck.ok) {
    pass("DATABASE_PATH dir", `${dbDirCheck.resolved} (${dbDirCheck.note})`);
  } else {
    fail("DATABASE_PATH dir", dbDirCheck.reason);
  }
  const uploadCheck = checkDirWritable(uploadDir);
  if (uploadCheck.ok) {
    pass("MEDIA_UPLOAD_DIR", `${uploadCheck.resolved} (${uploadCheck.note})`);
  } else {
    fail("MEDIA_UPLOAD_DIR", uploadCheck.reason);
  }

  const gameFiles = [
    "data/games/undercover-words.json",
    "data/games/werewolf-presets.json",
    "data/games/missions.json",
    "data/games/trivia.json",
  ];
  for (const rel of gameFiles) {
    const abs = path.join(REPO_ROOT, rel);
    try {
      const parsed = JSON.parse(fs.readFileSync(abs, "utf8"));
      if (!parsed || typeof parsed !== "object") {
        fail(rel, "Parsed JSON is not an object");
      } else {
        pass(rel, "Valid JSON catalog");
      }
    } catch (error) {
      fail(rel, error instanceof Error ? error.message : String(error));
    }
  }

  if (probeNetwork) {
    const issuer = getVal("OIDC_ISSUER_URL").replace(/\/+$/, "");
    if (issuer && !issuer.includes("example.com")) {
      try {
        const res = await fetch(`${issuer}/.well-known/openid-configuration`, {
          signal: AbortSignal.timeout(4000),
        });
        if (res.ok) {
          pass("OIDC Discovery", `HTTP ${res.status} at ${issuer}/.well-known/openid-configuration`);
        } else {
          fail("OIDC Discovery", `HTTP ${res.status}`);
        }
      } catch (error) {
        fail("OIDC Discovery", error instanceof Error ? error.message : String(error));
      }
    }
    const cosyEnabled = ["1", "true", "yes", "on"].includes(getVal("COSYVOICE_ENABLED", "false").toLowerCase());
    if (cosyEnabled) {
      const cosyUrl = getVal("COSYVOICE_BASE_URL", "http://127.0.0.1:50000").replace(/\/+$/, "");
      try {
        const res = await fetch(`${cosyUrl}/health`, { signal: AbortSignal.timeout(3000) });
        if (res.ok) {
          pass("CosyVoice Health", `HTTP ${res.status} at ${cosyUrl}/health`);
        } else {
          warn("CosyVoice Health", `HTTP ${res.status} (will fall back to Web Speech API)`);
        }
      } catch (error) {
        warn(
          "CosyVoice Health",
          `Unreachable (${error instanceof Error ? error.message : String(error)}; will fall back to Web Speech API)`
        );
      }
    }
  }

  console.log(`=== Summary: ${failures} failure(s), ${warnings} warning(s) ===`);
  process.exit(failures > 0 ? 1 : 0);
}

void run();
