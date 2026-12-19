// T-053 step 7 (CR-049, CR-050): a message left `sending` by a crash is
// never sent again automatically; when the sync reads its copy in the
// mailbox's Sent folder, it is settled `sent` with `message.sent`.
import { SEND_RECONCILE_HOURS, SEND_STUCK_MINUTES } from "@ce/core/constants";
import { eq, messages } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  connectedSmtp,
  db,
  eventsOfType,
  messageRows,
  provisionedWorkspace,
  sendCold,
  useInbound,
} from "./fixtures/inbound.ts";

useInbound();

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

describe("a stuck send", () => {
  it("CR-050 its Sent copy settles a message left sending", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    // The provider took it, then the Worker stopped before the row was settled.
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(messages, { status: "sending", sentAt: null }, eq(messages.id, cold.messageId)),
    ]);
    await mailbox.read();
    const [row] = (await messageRows(workspaceId)).filter((each) => each.id === cold.messageId);
    expect(row).toMatchObject({ status: "sent", direction: "outbound" });
    expect(row?.sentAt).not.toBeNull();
    expect(row?.providerMessageId).not.toBeNull();
    // Stored once, and announced sent twice: when it was sent, and when its copy settled it.
    expect(await messageRows(workspaceId)).toHaveLength(1);
    expect(await eventsOfType(workspaceId, ["message.sent"])).toHaveLength(2);
  });

  it("CR-139 one whose Sent copy was read before it got stuck is looked for, and settled", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await mailbox.read();
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(messages, { status: "sending", sentAt: null }, eq(messages.id, cold.messageId)),
    ]);
    const stuckOf = async () =>
      (await messageRows(workspaceId)).find((each) => each.id === cold.messageId)?.status;
    // Not stuck yet: the copy is not looked for.
    await mailbox.read();
    expect(await stuckOf()).toBe("sending");
    clock.advance(SEND_STUCK_MINUTES * MS_PER_MINUTE);
    await mailbox.read();
    expect(await stuckOf()).toBe("sent");
  });

  it("CR-139 one stuck longer than SEND_RECONCILE_HOURS is left for a person", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await mailbox.read();
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(messages, { status: "sending", sentAt: null }, eq(messages.id, cold.messageId)),
    ]);
    clock.advance(SEND_RECONCILE_HOURS * MS_PER_HOUR + MS_PER_MINUTE);
    await mailbox.read();
    const [row] = (await messageRows(workspaceId)).filter((each) => each.id === cold.messageId);
    expect(row?.status).toBe("sending");
  });
});
