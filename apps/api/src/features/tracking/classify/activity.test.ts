// T-059: a message's labelled opens and clicks through the API (AC-F047-2):
// people only by default, every event when asked, and only for a message in
// a mailbox the member may see. The mailboxes API harness's guard records
// each permission asked for. Rows are written as tracking and the
// classifier write them. Fake ids and values only.
import { TRACKING_ACTIVITY_EVENTS_MAX } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import type { TrackingLabel } from "@ce/core/tracking-signals";
import { MS_PER_DAY } from "@ce/core/time";
import { messages, resourceScopes, trackingEvents } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  checked,
  clock,
  db,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi,
} from "../../mailboxes/fixtures/mailboxes-api.ts";

useMailboxesApi();

async function sentMessage(workspaceId: Id<"ws">, scope: "shared" | "personal") {
  const mailboxId = newId("mbx");
  const messageId = newId("msg");
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  await database.batch([
    workspace.insert(resourceScopes, {
      resourceType: "mailbox",
      resourceId: mailboxId,
      ownerId: "0123456789abcdef01234567",
      scope,
    }),
    workspace.insert(messages, {
      id: messageId,
      mailboxId,
      direction: "outbound",
      purpose: "cold",
      status: "sent",
      idempotencyKey: `enr_test:${crypto.randomUUID()}:1`,
      attempts: 1,
      rfcMessageId: `<${crypto.randomUUID()}@outreach.example>`,
      inReplyTo: null,
      references: [],
      providerMessageId: null,
      providerThreadId: null,
      threadId: null,
      templateId: null,
      subject: "Payments",
      fromAddress: "sam@outreach.example",
      addresses: { to: ["priya@northwind.example"], cc: [] },
      rawKey: null,
      sentAt: clock.now(),
      failureCode: null,
      requestedBy: "usr_owner",
    }),
  ]);
  return messageId;
}

async function recorded(
  workspaceId: Id<"ws">,
  messageId: string,
  rows: readonly { kind: "open" | "click"; label: TrackingLabel | null; after: number }[],
) {
  const database = db();
  const workspace = database.forWorkspace(workspaceId);
  await database.batch(
    rows.map((row) =>
      workspace.insert(trackingEvents, {
        id: newId("evt"),
        messageId,
        kind: row.kind,
        linkPosition: row.kind === "click" ? 1 : null,
        method: "GET",
        ipPrefix: "198.51.100.0/24",
        userAgent: "Mozilla/5.0",
        country: "US",
        asn: 7922,
        label: row.label,
        labelReason:
          row.label === null ? null : row.label === "machine" ? "vendor_network" : "browser",
        signalsVersion: row.label === null ? null : 1,
        occurredAt: clock.now() + row.after,
        expiresAt: clock.now() + 365 * MS_PER_DAY,
      }),
    ),
  );
}

interface Activity {
  include: string;
  opens: number;
  clicks: number;
  more: boolean;
  events: { kind: string; label: string | null; reason: string | null }[];
}

describe("tracking activity", () => {
  it("AC-F047-2 reports show people by default; machines and unclassified events only when asked", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const messageId = await sentMessage(workspaceId, "shared");
    await recorded(workspaceId, messageId, [
      { kind: "open", label: "machine", after: 1000 },
      { kind: "click", label: "machine", after: 2000 },
      { kind: "open", label: "likely_person", after: 60_000 },
      { kind: "click", label: "person", after: 120_000 },
      { kind: "open", label: null, after: 180_000 },
    ]);
    const as = member(workspaceId);
    checked.length = 0;
    const people = await send("GET", `/v1/tracking/messages/${messageId}/activity`, as);
    expect(people.status).toBe(200);
    expect(checked).toContain("resources.read");
    const shown = await people.json<Activity>();
    expect(shown).toMatchObject({ include: "people", opens: 1, clicks: 1, more: false });
    expect(shown.events.map((event) => [event.kind, event.label, event.reason])).toEqual([
      ["click", "person", "browser"],
      ["open", "likely_person", "browser"],
    ]);
    expect(JSON.stringify(shown)).not.toContain("198.51.100");
    expect(JSON.stringify(shown)).not.toContain("Mozilla");

    const all = await (
      await send("GET", `/v1/tracking/messages/${messageId}/activity?include=all`, as)
    ).json<Activity>();
    expect(all).toMatchObject({ include: "all", opens: 3, clicks: 2 });
    expect(all.events.map((event) => event.label)).toEqual([
      null,
      "person",
      "likely_person",
      "machine",
      "machine",
    ]);
    expect(
      (await send("GET", `/v1/tracking/messages/${messageId}/activity?include=bots`, as)).status,
    ).toBe(400);
  });

  it("AC-F047-2 lists at most TRACKING_ACTIVITY_EVENTS_MAX events and says there are more", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const messageId = await sentMessage(workspaceId, "shared");
    await recorded(
      workspaceId,
      messageId,
      Array.from({ length: TRACKING_ACTIVITY_EVENTS_MAX + 1 }, (_, index) => ({
        kind: "open" as const,
        label: "person" as const,
        after: index * 1000,
      })),
    );
    const shown = await (
      await send("GET", `/v1/tracking/messages/${messageId}/activity`, member(workspaceId))
    ).json<Activity>();
    expect(shown.events).toHaveLength(TRACKING_ACTIVITY_EVENTS_MAX);
    expect(shown.more).toBe(true);
  });

  it("AC-F047-2 a message the member may not see, or of another workspace, is 404", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const hidden = await sentMessage(workspaceId, "personal");
    const as = member(workspaceId);
    const path = (id: string) => `/v1/tracking/messages/${id}/activity`;
    expect((await send("GET", path(hidden), as)).status).toBe(404);
    expect((await send("GET", path(newId("msg")), as)).status).toBe(404);
    const other = await provisionedWorkspace();
    const foreign = await sentMessage(other.workspaceId, "shared");
    const response = await send("GET", path(foreign), as);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "tracking.message_not_found" } });
    expect((await send("GET", path(foreign), { ...as, deny: "resources.read" })).status).toBe(403);
  });
});
