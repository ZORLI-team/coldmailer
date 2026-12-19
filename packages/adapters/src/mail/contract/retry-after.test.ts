// CR-139: a provider's Retry-After header, as seconds or an HTTP date.
import { describe, expect, it } from "vitest";
import { errorForStatus as gmailError } from "../gmail/api.ts";
import { errorForStatus as graphError } from "../graph/api.ts";
import { retryAfterSeconds } from "./retry-after.ts";

const NOW = Date.parse("2026-12-18T12:00:00Z");

describe("retryAfterSeconds", () => {
  it("reads seconds and HTTP dates, and nothing else", () => {
    expect(retryAfterSeconds(new Headers({ "Retry-After": "120" }), NOW)).toBe(120);
    expect(
      retryAfterSeconds(new Headers({ "Retry-After": "Fri, 18 Dec 2026 12:01:30 GMT" }), NOW),
    ).toBe(90);
    expect(
      retryAfterSeconds(new Headers({ "Retry-After": "Fri, 18 Dec 2026 11:00:00 GMT" }), NOW),
    ).toBe(0);
    expect(retryAfterSeconds(new Headers({ "Retry-After": "soon" }), NOW)).toBeUndefined();
    expect(retryAfterSeconds(new Headers(), NOW)).toBeUndefined();
  });

  it("rides on Gmail's and Graph's rate-limit errors for the event runtime", () => {
    for (const errorFor of [gmailError, graphError]) {
      expect(errorFor(429, 30)?.details).toEqual({ status: 429, retryAfterSeconds: 30 });
      expect(errorFor(429)?.details).toEqual({ status: 429 });
    }
  });
});
