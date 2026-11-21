// T-005 integration: the @ce/core primitives inside workerd, where the API runs them.
import { DAILY_CAP_WARMED, RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS, isRetryable } from "@ce/core/errors";
import { idTime, isId, newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("T-005 core primitives on the Workers runtime", () => {
  it("runs inside workerd, not Node", () => {
    expect(navigator.userAgent).toBe("Cloudflare-Workers");
  });

  it("AC-F003-1 reads constants from @ce/core/constants", () => {
    expect(DAILY_CAP_WARMED).toBe(30);
    expect(RETRY_DELAYS_SECONDS.length).toBeGreaterThan(0);
  });

  it("AC-F003-3 newId uses the Workers crypto for sortable prefixed ULIDs", () => {
    const first = newId("ws");
    const second = newId("ws");
    expect(isId(first, "ws")).toBe(true);
    expect(second > first).toBe(true);
    expect(Math.abs(idTime(first) - Date.now())).toBeLessThan(60_000);
  });

  it("AC-F003-2 AppError keeps its kind and code across the runtime", () => {
    const error = new AppError(CORE_ERRORS.unavailable, { details: { host: "smtp.example.org" } });
    expect(error).toBeInstanceOf(Error);
    expect(isRetryable(error)).toBe(true);
    expect(error.toJSON()).toMatchObject({ code: "dependency.unavailable", kind: "retryable" });
  });

  it("AC-F003-4 the default logger writes one masked JSON line to the Workers console", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const correlationId = newId("cor");
    createLogger({ correlationId }).info("synced jane.doe@acme.com", { accessToken: "ya29.x" });
    expect(info).toHaveBeenCalledTimes(1);
    const line = String(info.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({
      level: "info",
      msg: "synced j***@acme.com",
      correlationId,
      accessToken: "[redacted]",
    });
  });
});
