// T-023 steps 4 and 5: `workspace.archived` stops the workspace's mailboxes
// (through the coordinator's handler and this feature's lister), and nothing
// connects, syncs or sends for an archived workspace (AC-F012-2, CR-027) or
// from a mailbox whose ownership state is not `active` (CR-028).
import { AppError } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { and, eq, resourceScopes } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { testRuntime } from "../../events/fixtures/runtime.ts";
import { handlers } from "../../events/handlers/index.ts";
import { errorOf } from "../../http/fixtures/http.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { workspaceMailboxes } from "../../objects/mailbox-coordinator/archive.ts";
import { usableMailbox } from "./guard.ts";
import {
  connectOAuth,
  db,
  member,
  providerApp,
  provisionedWorkspace,
  send,
  smtpBody,
  start,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";

useMailboxesApi();

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return error instanceof AppError ? error.code : "not an AppError";
  }
}

describe("archived workspaces and inactive mailboxes", () => {
  it("AC-F012-2 workspace.archived stops the coordinators of the workspace's connected mailboxes", async () => {
    const workspace = await provisionedWorkspace();
    const other = await provisionedWorkspace();
    const as = member(workspace.workspaceId);
    const id = await connectOAuth(as, (await providerApp(workspace.workspaceId)).id);
    const untouched = await connectOAuth(
      member(other.workspaceId),
      (await providerApp(other.workspaceId)).id,
    );
    expect(await workspaceMailboxes.list(db(), workspace.workspaceId)).toEqual([id]);

    const event = createEvent(getEvent("workspace.archived", 1), {
      workspaceId: workspace.workspaceId,
      correlationId: newId("cor"),
      subject: null,
      payload: { workspaceId: workspace.workspaceId },
    });
    expect(await deliver(testRuntime(handlers).runtime, event)).toMatchObject({ acked: true });
    expect((await coordinatorFor(env.MAILBOX_COORDINATOR, id).status())?.health).toBe("stopped");
    const kept = await coordinatorFor(env.MAILBOX_COORDINATOR, untouched).status();
    expect(kept?.health).toBe("healthy");
  });

  it("AC-F012-2 refuses to connect, sync or send for an archived workspace", async () => {
    const workspace = await provisionedWorkspace();
    const as = member(workspace.workspaceId);
    const app = await providerApp(workspace.workspaceId);
    const id = await connectOAuth(as, app.id);
    expect(await workspace.archive()).toBe("archived");

    const oauth = await start(as, app.id);
    expect(oauth.response.status).toBe(403);
    expect((await errorOf(oauth.response)).code).toBe("mailbox.workspace_inactive");
    const smtp = await send("POST", "/v1/mailboxes/smtp", as, smtpBody());
    expect((await errorOf(smtp)).code).toBe("mailbox.workspace_inactive");
    expect(await codeOf(usableMailbox(db(), workspace.workspaceId, id))).toBe(
      "mailbox.workspace_inactive",
    );
  });

  it("AC-F012-2 never syncs or sends from a mailbox that is removed or not active (CR-028)", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const id = await connectOAuth(as, (await providerApp(workspaceId)).id);
    expect((await usableMailbox(db(), workspaceId, id)).id).toBe(id);

    const database = db();
    const mark = (state: "awaiting_transfer" | "awaiting_reconnection" | "active") =>
      database.batch([
        database
          .forWorkspace(workspaceId)
          .update(
            resourceScopes,
            { state },
            and(eq(resourceScopes.resourceType, "mailbox"), eq(resourceScopes.resourceId, id)),
          ),
      ]);
    for (const state of ["awaiting_transfer", "awaiting_reconnection"] as const) {
      await mark(state);
      expect(await codeOf(usableMailbox(db(), workspaceId, id))).toBe("mailbox.not_usable");
    }
    await mark("active");
    await send("DELETE", `/v1/mailboxes/${id}`, as);
    expect(await codeOf(usableMailbox(db(), workspaceId, id))).toBe("mailbox.not_usable");
    const unknown: Id<"mbx"> = newId("mbx");
    expect(await codeOf(usableMailbox(db(), workspaceId, unknown))).toBe("mailbox.not_usable");
  });
});
