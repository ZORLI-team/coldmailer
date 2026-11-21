import { describe, expect, it, vi } from "vitest";
import { reauthAllowed } from "../src/components/app/reauth.tsx";
import { onReauth, requestReauth } from "../src/lib/reauth.ts";

describe("confirming a sign-in again (AC-F011-4)", () => {
  it("tells the listener each time the API asks for a recent sign-in, until it stops listening", () => {
    const listener = vi.fn();
    const stop = onReauth(listener);
    requestReauth();
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    requestReauth();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("starts a fresh sign-in at most once a minute, so a refusal never loops", () => {
    const start = 10_000_000;
    expect(reauthAllowed(start)).toBe(true);
    expect(reauthAllowed(start + 1_000)).toBe(false);
    expect(reauthAllowed(start + 61_000)).toBe(true);
  });
});
