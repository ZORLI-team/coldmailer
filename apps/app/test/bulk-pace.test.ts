// CR-248: many rows are changed at a rate the API allows, and a row the rate
// limit refused is tried again after the wait the API asks for.
import { ApiError } from "@ce/client";
import { BULK_REQUESTS_PER_MINUTE } from "@ce/core/constants";
import { MS_PER_MINUTE, MS_PER_SECOND } from "@ce/core/time";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paced } from "../src/components/bulk/pace.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const refused = (code: string, details: Record<string, unknown> = {}) =>
  new ApiError({ code, details } as ConstructorParameters<typeof ApiError>[0]);

describe("changing many rows", () => {
  it("CR-248 starts more rows than a minute allows one after another, and fewer at once", async () => {
    const rows = BULK_REQUESTS_PER_MINUTE + 1;
    const run = vi.fn(() => Promise.resolve());
    const many = paced(rows, vi.fn());
    const all = Promise.all(Array.from({ length: rows }, () => many(run)));
    await vi.advanceTimersByTimeAsync(MS_PER_MINUTE / 2);
    expect(run.mock.calls.length).toBeGreaterThan(0);
    expect(run.mock.calls.length).toBeLessThanOrEqual(BULK_REQUESTS_PER_MINUTE / 2 + 1);
    await vi.advanceTimersByTimeAsync(MS_PER_MINUTE);
    await all;
    expect(run).toHaveBeenCalledTimes(rows);
    const few = vi.fn(() => Promise.resolve());
    const inTurn = paced(2, vi.fn());
    await Promise.all([inTurn(few), inTurn(few)]);
    expect(few).toHaveBeenCalledTimes(2);
  });

  it("CR-248 waits as long as the API asks, says so, and tries the row again", async () => {
    const waiting = vi.fn();
    const inTurn = paced(2, waiting);
    const limited = refused("http.rate_limited", { retryAfterSeconds: 30 });
    const run = vi.fn().mockRejectedValueOnce(limited).mockResolvedValue(undefined);
    const other = vi.fn(() => Promise.resolve());
    const first = inTurn(run);
    await vi.advanceTimersByTimeAsync(0);
    const second = inTurn(other);
    await vi.advanceTimersByTimeAsync(29 * MS_PER_SECOND);
    expect(run).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    expect(waiting.mock.calls).toEqual([[true]]);
    await vi.advanceTimersByTimeAsync(MS_PER_SECOND);
    await Promise.all([first, second]);
    expect(run).toHaveBeenCalledTimes(2);
    expect(waiting.mock.calls).toEqual([[true], [false]]);
  });

  it("CR-248 any other refusal is not tried again", async () => {
    const run = vi.fn().mockRejectedValue(refused("archive.in_use"));
    await expect(paced(1, vi.fn())(run)).rejects.toMatchObject({ code: "archive.in_use" });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
