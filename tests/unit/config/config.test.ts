import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../server/framework/config";

describe("loadConfig production & proxy settings", () => {
  it("defaults HOST to 127.0.0.1 and TRUST_PROXY to false", () => {
    const cfg = loadConfig(undefined, undefined, {});
    expect(cfg.host).toBe("127.0.0.1");
    expect(cfg.trustProxy).toBe(false);
  });

  it("parses custom HOST and TRUST_PROXY flags cleanly", () => {
    const cfg = loadConfig(undefined, undefined, {
      HOST: "0.0.0.0",
      TRUST_PROXY: "true",
      PORT: "4100",
    });
    expect(cfg.host).toBe("0.0.0.0");
    expect(cfg.trustProxy).toBe(true);
    expect(cfg.port).toBe(4100);
  });

  it("rejects placeholder or short SESSION_SECRET in production", () => {
    expect(() =>
      loadConfig(undefined, undefined, {
        NODE_ENV: "production",
        SESSION_SECRET: "replace_with_real_secret",
      })
    ).toThrow(/SESSION_SECRET/);

    expect(() =>
      loadConfig(undefined, undefined, {
        NODE_ENV: "production",
        SESSION_SECRET: "too-short",
      })
    ).toThrow(/32 characters/);

    const validProd = loadConfig(undefined, undefined, {
      NODE_ENV: "production",
      SESSION_SECRET: "0123456789abcdef0123456789abcdef",
      TRUST_PROXY: "1",
    });
    expect(validProd.trustProxy).toBe(true);
  });
});
