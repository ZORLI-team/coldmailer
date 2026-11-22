// CR-123 PERF-6: mailbox.health_changed writes the health onto the mailbox's
// row, and listing mailboxes reads it from there instead of asking each
// coordinator. Local D1 with the scripted OAuth connector.
import { createEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { testRuntime } from "../../events/fixtures/runtime.ts";
import { createHandlerRegistry } from "../../events/registry.ts";
import {
  call,
  connectOAuth,
  member,
  providerApp,
  provisionedWorkspace,
  rowsOf,
  useMailboxesApi,
} from "./fixtures/mailboxes-api.ts";
import { healthRecorder } from "./health.ts";

useMailboxesApi();

describe("mailbox health on the row", () => {
  it("CR-123 PERF-6 a health change is kept on the mailbox and listing reads it", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const id = await connectOAuth(as, (await providerApp(workspaceId)).id);
    expect((await rowsOf(workspaceId)).mailboxes[0]?.health).toBeNull();

    const event = createEvent(getEvent("mailbox.health_changed", 1), {
      workspaceId,
      correlationId: newId("cor"),
      subject: `mailbox:${id}`,
      payload: { mailboxId: id, health: "reconnect_needed", previousHealth: "healthy" },
    });
    const registry = createHandlerRegistry().on("mailbox.health_changed", healthRecorder());
    expect(await deliver(testRuntime(registry).runtime, event)).toMatchObject({ acked: true });
    expect((await rowsOf(workspaceId)).mailboxes[0]?.health).toBe("reconnect_needed");

    // The coordinator itself still says healthy: the list answer comes from the row.
    const listed = await (await call("/v1/mailboxes", as)).json<{ items: { status: string }[] }>();
    expect(listed.items.map((item) => item.status)).toEqual(["reconnect_needed"]);
  });
});
