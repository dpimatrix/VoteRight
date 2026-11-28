import { describe, expect, it } from "vitest";
import { snapshotUrl } from "./citations";
import { hit } from "./rateLimit";
import { contextHashForIp, ipFromHeaders, networkKey } from "./requestContext";
import { openSecret, sealSecret } from "./secrets";
import { capText, hostOf, httpsUrl, isUuid, safeBackPath } from "./validate";

describe("httpsUrl", () => {
  it("accepts a normal https link", () => {
    expect(httpsUrl(" https://www.example.org/a?b=1 ")).toBe("https://www.example.org/a?b=1");
  });
  it("rejects anything that is not a real https URL", () => {
    for (const bad of ["washingtonpost.com/x", "http://example.org", "javascript:alert(1)", "https://localhost/x", "https://user:pw@example.org/", "", null, 5]) {
      expect(httpsUrl(bad)).toBeNull();
    }
  });
  it("labels a link by its own host", () => {
    expect(hostOf("https://www.example.org/story")).toBe("example.org");
  });
});

describe("safeBackPath", () => {
  it("keeps a same-site path", () => {
    expect(safeBackPath("/debates/1?lang=es", "/")).toBe("/debates/1?lang=es");
  });
  it("refuses anything that could leave the site", () => {
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example", "debates", "/a\nb", undefined]) {
      expect(safeBackPath(bad, "/debates")).toBe("/debates");
    }
  });
});

describe("isUuid / capText", () => {
  it("recognizes uuids", () => {
    expect(isUuid("00000000-0000-4000-8000-000000000901")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
  it("trims and caps", () => {
    expect(capText("  abcdef  ", 3)).toBe("abc");
    expect(capText(null, 3)).toBe("");
  });
});

describe("request context (audit H4)", () => {
  const get = (h: Record<string, string>) => (n: string) => h[n] ?? null;
  it("prefers Cloudflare's header and ignores a spoofed X-Forwarded-For", () => {
    expect(ipFromHeaders(get({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "1.1.1.1" }))).toBe("203.0.113.9");
  });
  it("takes only the first X-Forwarded-For hop, and only if it is an IP", () => {
    expect(ipFromHeaders(get({ "x-forwarded-for": "198.51.100.7, 10.0.0.1" }))).toBe("198.51.100.7");
    expect(ipFromHeaders(get({ "x-forwarded-for": "garbage" }))).toBeNull();
    expect(ipFromHeaders(get({}))).toBeNull();
  });
  it("groups a whole IPv6 /64 under one key", () => {
    expect(networkKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe(networkKey("2001:db8:1:2::1"));
    expect(networkKey("2001:db8:1:2::1")).not.toBe(networkKey("2001:db8:1:3::1"));
    expect(networkKey("203.0.113.9")).toBe("203.0.113.9");
  });
  it("hashes the network only, so a changed User-Agent cannot change the context", () => {
    expect(contextHashForIp("203.0.113.9")).toBe(contextHashForIp("203.0.113.9"));
    expect(contextHashForIp(null)).toBeNull();
  });
});

describe("rate limit window", () => {
  it("allows up to max, blocks after, and resets when the window passes", () => {
    let b = hit(undefined, 0, 2, 1000);
    expect(b.allowed).toBe(true);
    b = hit(b.bucket, 10, 2, 1000);
    expect(b.allowed).toBe(true);
    b = hit(b.bucket, 20, 2, 1000);
    expect(b.allowed).toBe(false);
    b = hit(b.bucket, 1001, 2, 1000);
    expect(b.allowed).toBe(true);
  });
});

describe("archive snapshots (audit M2)", () => {
  it("accepts only a timestamped Wayback capture", () => {
    expect(snapshotUrl("https://web.archive.org/web/20261128101500/https://example.org/")).not.toBeNull();
    expect(snapshotUrl("https://web.archive.org/web/0/https://example.org/")).toBeNull();
    expect(snapshotUrl("https://web.archive.org/web/https://example.org/")).toBeNull();
    expect(snapshotUrl(null)).toBeNull();
  });
});

describe("sealed secrets", () => {
  it("round-trips and passes legacy plaintext through", () => {
    const prev = process.env.ADMIN_SESSION_SECRET;
    process.env.ADMIN_SESSION_SECRET = "unit-test-secret";
    try {
      const sealed = sealSecret("JBSWY3DPEHPK3PXP");
      expect(sealed.startsWith("enc:v1:")).toBe(true);
      expect(openSecret(sealed)).toBe("JBSWY3DPEHPK3PXP");
      expect(openSecret("JBSWY3DPEHPK3PXP")).toBe("JBSWY3DPEHPK3PXP");
      expect(openSecret(null)).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.ADMIN_SESSION_SECRET;
      else process.env.ADMIN_SESSION_SECRET = prev;
    }
  });
});
