// CR-139: an approved reply answers as Reply All does: to the Reply-To the
// prospect named (or the sender), copied to the colleagues they addressed,
// never to the mailbox itself or to anyone suppressed.
import { createLogger } from "@ce/core/logger";
import { newId } from "@ce/core/ids";
import { eq, messages } from "@ce/db";
import { describe, expect, it } from "vitest";
import { suppressAddress } from "../suppression/index.ts";
import { approveDraft } from "./approve.ts";
import {
  approvalContext,
  approverFor,
  db,
  draftOf,
  sentReplies,
  untilSent,
  useApproval,
  waitingDraft,
} from "./fixtures/approval.ts";

useApproval();

describe("who an approved reply goes to", () => {
  it("CR-139 the Reply-To, copied to the prospect's colleagues, without the mailbox or a suppressed one", async () => {
    const replied = await waitingDraft();
    const { workspaceId } = replied;
    const context = approvalContext(approverFor(workspaceId));
    const basis = (await draftOf(workspaceId, replied.draftId)).messageId;
    const database = db();
    await database.batch([
      database.forWorkspace(workspaceId).update(
        messages,
        {
          addresses: {
            to: [replied.mailbox.me.address.toUpperCase(), "ana@northwind.example"],
            cc: ["ben@northwind.example", "gone@northwind.example"],
            replyTo: ["deals@northwind.example"],
          },
        },
        eq(messages.id, basis),
      ),
    ]);
    await suppressAddress(
      {
        runtime: context.runtime,
        logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
      },
      {
        workspaceId,
        address: "gone@northwind.example",
        reason: "unsubscribed",
        contactId: null,
        unsubscribe: null,
        actor: null,
        correlationId: newId("cor"),
      },
    );
    await approveDraft(context, { draftId: replied.draftId, version: replied.version });
    expect(await untilSent(replied)).toBe("sent");
    const [reply] = await sentReplies(workspaceId);
    expect(reply?.addresses).toEqual({
      to: ["deals@northwind.example"],
      cc: ["ana@northwind.example", "ben@northwind.example"],
    });
  });
});
