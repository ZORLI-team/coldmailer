// CR-153: the rules one deployment's parts share to find each other (D-024).
import { describe, expect, it } from "vitest";
import { isLocalHost, isSecureUrl, siblingOrigin } from "./index.ts";

describe("siblingOrigin", () => {
  it("CR-153 the app and the API name each other", () => {
    for (const [app, api] of [
      ["https://mail-app.you.workers.dev", "https://mail-api.you.workers.dev"],
      ["https://app.example.com", "https://api.example.com"],
    ] as const) {
      expect(siblingOrigin(`${app}/setup?x=1`, "app")).toBe(api);
      expect(siblingOrigin(api, "api")).toBe(app);
    }
  });

  it("CR-153 answers null for an address with no such part, a port, plain http or none", () => {
    for (const address of [
      "https://mail.example.com",
      "https://app.example.com:8443",
      "http://app.example.com",
      "https://app",
      "not a url",
      undefined,
    ])
      expect(siblingOrigin(address, "app"), address).toBeNull();
  });
});

describe("secure addresses", () => {
  it("CR-153 plain http is only for this machine", () => {
    expect(isLocalHost("[::1]")).toBe(true);
    expect(isLocalHost("localhost.evil.org")).toBe(false);
    expect(isSecureUrl(new URL("https://example.com"))).toBe(true);
    expect(isSecureUrl(new URL("http://127.0.0.1:8787"))).toBe(true);
    expect(isSecureUrl(new URL("http://example.com"))).toBe(false);
  });
});
