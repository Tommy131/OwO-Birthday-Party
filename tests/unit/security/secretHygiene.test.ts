import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "dist-server",
  "coverage",
  "test-results",
  "playwright-report",
  "runtime",
]);

function collectTrackableFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      collectTrackableFiles(path.join(dir, entry.name), out);
    } else if (entry.isFile()) {
      if (entry.name === ".env" || entry.name.startsWith(".env.") && entry.name !== ".env.example") {
        continue;
      }
      if (
        entry.name.endsWith(".7z") ||
        entry.name.endsWith(".db") ||
        entry.name.endsWith(".png") ||
        entry.name.endsWith(".webp") ||
        entry.name.endsWith(".jpg") ||
        entry.name.endsWith(".jpeg") ||
        entry.name.endsWith(".mp3") ||
        entry.name.endsWith(".wav") ||
        entry.name.endsWith(".ogg")
      ) {
        continue;
      }
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

describe("NFR-3 Open-Source Secret & OIDC Client ID Hygiene", () => {
  it("contains no real OwO OIDC client IDs or private secrets in git-trackable files", () => {
    const files = collectTrackableFiles(REPO_ROOT);
    const clientIdPattern = /\bowo_[0-9a-f]{32}\b/i;
    const violations: string[] = [];

    for (const filePath of files) {
      const rel = path.relative(REPO_ROOT, filePath).replaceAll("\\", "/");
      const content = fs.readFileSync(filePath, "utf8");
      if (clientIdPattern.test(content)) {
        violations.push(`${rel}: matched owo_<32-hex> OIDC client ID pattern`);
      }
    }

    expect(violations).toEqual([]);
  });

  it("never places real OIDC_CLIENT_SECRET or .env outside gitignore", () => {
    const gitignore = fs.readFileSync(path.join(REPO_ROOT, ".gitignore"), "utf8");
    expect(gitignore).toContain(".env");
    expect(gitignore).toContain("!.env.example");
    expect(gitignore).toContain("owo-birthday-party.7z");

    const envExample = fs.readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8");
    expect(envExample).toContain("OIDC_CLIENT_ID=replace_me");
    expect(envExample).toContain("OIDC_CLIENT_SECRET=replace_me");
  });
});
