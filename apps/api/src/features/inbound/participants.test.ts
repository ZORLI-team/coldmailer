// T-031: who takes part in a thread. A reply to all adds the colleagues it
// copies; every outside address of a thread is recorded once, however many
// a message names (AC-F025-2).
import { replyAll } from "@ce/testing/fixtures/mime";
import { describe, expect, it } from "vitest";
import {
  connectedSmtp,
  later,
  participantsOf,
  provisionedWorkspace,
  runHandlers,
  sendCold,
  servers,
  threadRows,
  useInbound,
} from "./fixtures/inbound.ts";

useInbound();

const COLLEAGUE = { name: "Arjun Mehta", address: "arjun.mehta@northwind.example" };

describe("thread participants", () => {
  it("AC-F025-2 a reply to all with a colleague in Cc joins the thread and adds the colleague", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await runHandlers(workspaceId, ["message.sent"]);
    const reply = replyAll({
      from: cold.to,
      to: mailbox.me,
      cc: [COLLEAGUE],
      subject: cold.subject,
      inReplyTo: cold.rfcMessageId,
      text: "Arjun runs our billing, copying him here.",
      at: later(),
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    const [thread] = await threadRows(workspaceId);
    expect(await participantsOf(workspaceId, thread?.id ?? "")).toEqual([
      [COLLEAGUE.address, "cc"],
      [cold.to.address, "to"],
    ]);
  });

  it("AC-F025-2 a reply copying a whole team stores it with every participant", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const team = Array.from({ length: 25 }, (_, index) => ({
      name: `Teammate ${String(index)}`,
      address: `teammate${String(index)}@northwind.example`,
    }));
    const reply = replyAll({
      from: cold.to,
      to: mailbox.me,
      cc: team,
      subject: cold.subject,
      inReplyTo: cold.rfcMessageId,
      text: "Looping in the whole finance team.",
      at: later(),
    });
    await servers.deliver(mailbox.address, reply.raw);
    await mailbox.read();
    const [thread] = await threadRows(workspaceId);
    expect(await participantsOf(workspaceId, thread?.id ?? "")).toHaveLength(team.length + 1);
  });
});
