// CR-139: a provider app's new client secret is written to the vault before
// the app's row. When the row then cannot be written, the vault is put back
// as it was, so a new secret never sits beside the old client id. Against
// local D1 and the vault, with fake values only.
import { createLogger } from "@ce/core/logger";
import { newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../events/runtime.ts";
import {
  clock,
  FAKE_CLIENT_SECRET,
  provisionedWorkspace,
  providerApp,
  useMailboxesApi,
  vault,
} from "../mailboxes/fixtures/mailboxes-api.ts";
import { secretNameOf } from "./model.ts";
import { updateApp } from "./update.ts";
import { createMailboxCounters } from "./usage.ts";

useMailboxesApi();

describe("a provider app's secret", () => {
  it("CR-139 is put back in the vault when the app's row cannot be written", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const app = await providerApp(workspaceId);
    const runtime = createEventRuntime(env, { now: () => clock.now() });
    const { db } = runtime;
    const failing: typeof db = {
      ...db,
      batch: () => Promise.reject(new Error("D1 is busy")),
    };
    const context = {
      runtime: { ...runtime, db: failing },
      vault: vault(),
      logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
      redirectUri: "https://api.example/v1/mailboxes/oauth/callback",
      mailboxes: createMailboxCounters(),
    };
    const change = { actor: "admin", correlationId: newId("cor") };
    await expect(
      updateApp(context, workspaceId, app.id, { clientSecret: "fake-new-secret" }, change),
    ).rejects.toThrow();
    const kept = await vault().forWorkspace(workspaceId).get(secretNameOf(app.id));
    expect(kept.reveal()).toBe(FAKE_CLIENT_SECRET);
  });
});
