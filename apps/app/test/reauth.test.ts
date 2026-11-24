import { ApiError } from "@ce/client";
import { describe, expect, it, vi } from "vitest";
import { reauthAllowed } from "../src/components/app/reauth.tsx";
import { onMissingKeys } from "../src/lib/permission-keys.ts";
import { createQueryClient } from "../src/lib/query-client.ts";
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

describe("a session that ended (CR-123, FLOW-4)", () => {
  const refused = (code: string) =>
    new ApiError({
      code,
      kind: "permanent",
      status: 401,
      message: code,
      details: {},
      correlationId: null,
      operationId: null,
    });

  it("an API answer of signed out, or of an old sign-in, asks for a fresh sign-in; a refusal does not", async () => {
    const listener = vi.fn();
    const stop = onReauth(listener);
    const client = createQueryClient();
    for (const code of ["auth.signed_out", "auth.recent_sign_in_required", "auth.forbidden"])
      await client
        .query({ queryKey: [code], queryFn: () => Promise.reject(refused(code)) })
        .catch(() => undefined);
    stop();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("a role with none of the permission keys (CR-123, FLOW-7)", () => {
  it("a refusal that names missing keys tells the shell; any other refusal does not", async () => {
    const listener = vi.fn();
    const stop = onMissingKeys(listener);
    const client = createQueryClient();
    const refusal = (reason: string | null) =>
      new ApiError({
        code: "auth.forbidden",
        kind: "permanent",
        status: 403,
        message: "forbidden",
        details:
          reason === null ? { permission: "events.read" } : { permission: "events.read", reason },
      });
    for (const reason of ["no_permission_keys", null, "private_content"])
      await client
        .query({ queryKey: [String(reason)], queryFn: () => Promise.reject(refusal(reason)) })
        .catch(() => undefined);
    stop();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
