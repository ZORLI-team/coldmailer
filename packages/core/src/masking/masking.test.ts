import { describe, expect, it } from "vitest";
import { isSecretKey, maskEmail, maskField, maskText, maskValue, REDACTED } from "./index.ts";

describe("masking", () => {
  it("AC-F003-4 masks every email address in text", () => {
    expect(maskEmail("jane.doe+x@mail.acme.io")).toBe("j***@mail.acme.io");
    expect(maskText("a@b.co and Bob <bob.smith@example.org>")).toBe(
      "a***@b.co and Bob <b***@example.org>",
    );
    expect(maskText("no address here, not@even")).toBe("no address here, not@even");
  });

  it("AC-F003-4 masks secret-shaped text", () => {
    expect(maskText("Authorization: Basic dXNlcjpwYXNz")).toBe("Authorization: Basic [redacted]");
    expect(maskText("key sk_test_abcdefghijklmnop1234")).toBe(`key ${REDACTED}`);
    expect(maskText("slack xoxb-123-456-abc")).toBe(`slack ${REDACTED}`);
    expect(maskText("org 0123456789abcdef01234567:Zm9vYmFyYmF6cXV4cXV1eA")).toBe(`org ${REDACTED}`);
  });

  it("AC-F003-4 redacts text under secret field names but keeps counts", () => {
    expect(isSecretKey("clientSecret")).toBe(true);
    expect(isSecretKey("MASTER_KEY")).toBe(true);
    expect(isSecretKey("sessionId")).toBe(true);
    expect(isSecretKey("mailboxId")).toBe(false);
    expect(isSecretKey("monkey")).toBe(false);
    expect(maskField("token", "abc")).toBe(REDACTED);
    expect(maskField("tokens", 1200)).toBe(1200);
    expect(maskField("credentials", { user: "x" })).toBe(REDACTED);
    expect(maskField("secret", null)).toBeNull();
  });

  it("copies values safely: dates, bigints, functions, cycles", () => {
    const cyclic: Record<string, unknown> = { name: "loop" };
    cyclic["self"] = cyclic;
    const shared = { id: 1 };
    expect(
      maskValue({
        at: new Date(Date.UTC(2026, 0, 1)),
        bad: new Date(Number.NaN),
        big: BigInt(12),
        fn: () => 1,
        cyclic,
        pair: [shared, shared],
      }),
    ).toEqual({
      at: "2026-01-01T00:00:00.000Z",
      bad: null,
      big: "12",
      fn: undefined,
      cyclic: { name: "loop", self: "[circular]" },
      pair: [{ id: 1 }, { id: 1 }],
    });
  });

  it("flattens errors with masked message, stack and cause", () => {
    const error = new Error("failed for a@b.co", { cause: "x@y.co" });
    const masked = maskValue(error) as Record<string, unknown>;
    expect(masked["message"]).toBe("failed for a***@b.co");
    expect(masked["cause"]).toBe("x***@y.co");
    expect(String(masked["stack"])).not.toContain("a@b.co");
  });
});
