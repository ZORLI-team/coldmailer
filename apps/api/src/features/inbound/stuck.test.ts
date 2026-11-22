// T-053 step 7 (CR-049, CR-050): a message left `sending` by a crash is
// never sent again automatically; when the sync reads its copy in the
// mailbox's Sent folder, it is settled `sent` with `message.sent`.
import { eq, messages } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  connectedSmtp,
  db,
  eventsOfType,
  messageRows,
  provisionedWorkspace,
  sendCold,
  useInbound,
} from "./fixtures/inbound.ts";

useInbound();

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
});
