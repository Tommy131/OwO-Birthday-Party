import { describe, expect, it } from "vitest";
import { sanitizeAvatarUrl } from "../../../server/features/auth/domain/idToken.js";
import { openDatabase } from "../../../server/framework/database.js";
import { SqliteAuthStore } from "../../../server/features/auth/infrastructure/sqliteAuthStore.js";

describe("sanitizeAvatarUrl", () => {
  it("keeps plain https pictures", () => {
    expect(sanitizeAvatarUrl("https://sso.example/u/1.png")).toBe("https://sso.example/u/1.png");
  });

  it.each([
    "http://sso.example/1.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "https://user:pw@sso.example/1.png",
    "not a url",
    "",
    "https://sso.example/" + "a".repeat(500),
  ])("drops %j", (raw) => {
    expect(sanitizeAvatarUrl(raw)).toBeNull();
  });

  it("drops non-strings", () => {
    expect(sanitizeAvatarUrl(undefined)).toBeNull();
    expect(sanitizeAvatarUrl(42)).toBeNull();
  });
});

describe("SSO avatar storage", () => {
  const login = (store: SqliteAuthStore, avatarUrl: string | null) =>
    store.upsertUserFromSso({
      ssoSub: "sub-1",
      username: "mia",
      displayName: "Mia",
      email: null,
      avatarUrl,
      roleIfNewOrWhitelisted: "guest",
      isWhitelistedHost: false,
      preferredLocale: "en",
    });

  it("stores the picture, refreshes it on login and clears it when the provider sends none", () => {
    const store = new SqliteAuthStore(openDatabase(":memory:"));
    expect(login(store, "https://sso.example/a.png").avatarUrl).toBe("https://sso.example/a.png");
    expect(login(store, "https://sso.example/b.png").avatarUrl).toBe("https://sso.example/b.png");
    expect(login(store, null).avatarUrl).toBeNull();
  });
});
