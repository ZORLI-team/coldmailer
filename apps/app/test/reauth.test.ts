import { describe, expect, it, vi } from "vitest";
import { onReauth, requestReauth } from "../src/lib/reauth.ts";

describe("confirming a sign-in again (AC-F011-4)", () => {
  it("asks once, then stays quiet for a minute so a refusal never loops", () => {
    const listener = vi.fn();
    const stop = onReauth(listener);
    const start = 10_000_000;
    requestReauth(start);
    requestReauth(start + 1_000);
    expect(listener).toHaveBeenCalledTimes(1);
    requestReauth(start + 61_000);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    requestReauth(start + 200_000);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
