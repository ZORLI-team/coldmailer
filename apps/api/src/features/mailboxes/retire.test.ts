// CR-123 DATA-2: archiving a workspace retires its mailboxes as their owners'
// removal would: tokens revoked at the provider, secrets wiped, mailboxes
// marked removed, `credential.removed` acted by the system. A second run
// retires nothing more. Local D1 with the scripted provider.
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../events/runtime.ts";
import { retireWorkspaceMailboxes } from "./retire.ts";
import type { MailboxesContext } from "./context.ts";
import {
  clock,
  connectOAuth,
  member,
  provider,
  providerApp,
  provisionedWorkspace,
  rowsOf,
  send,
  smtpBody,
  useMailboxesApi,
  vault,
} from "./fixtures/mailboxes-api.ts";
import { oauthConnectors } from "./oauth/connector.ts";
import { mailServerTesters } from "./smtp/tester.ts";

useMailboxesApi();

function context(): MailboxesContext {
  const runtime = createEventRuntime(env, { now: () => clock.now() });
  return {
    runtime,
    vault: vault(),
    logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
    coordinators: env.MAILBOX_COORDINATOR,
    kv: env.CACHE,
    connectors: oauthConnectors,
    testers: mailServerTesters,
    redirectUri: "",
  };
}

describe("archiving a workspace", () => {
  it("CR-123 DATA-2 revokes and wipes every mailbox's credentials, once", async () => {
    const { workspaceId, archive } = await provisionedWorkspace();
    const app = await providerApp(null);
    const as = member(workspaceId);
    const oauth = await connectOAuth(as, app.id);
    expect((await send("POST", "/v1/mailboxes/smtp", as, smtpBody())).status).toBe(201);
    await archive();

    expect(await retireWorkspaceMailboxes(context(), workspaceId, newId("cor"))).toBe(2);
    expect(provider.revokes).toHaveLength(1);
    expect(provider.revokes[0]?.token).toMatch(/^fake-refresh-/);
    const rows = await rowsOf(workspaceId);
    expect(rows.secrets).toEqual([]);
    expect(rows.credentials).toEqual([]);
    expect(rows.mailboxes.every((row) => row.removedAt !== null)).toBe(true);
    const removed = rows.events.filter((event) => event.type === "credential.removed");
    expect(removed.map((event) => event.actor)).toEqual(["system", "system"]);
    expect(removed.map((event) => event.subject)).toContain(`mailbox:${oauth}`);

    expect(await retireWorkspaceMailboxes(context(), workspaceId, newId("cor"))).toBe(0);
    expect(provider.revokes).toHaveLength(1);
  });
});
