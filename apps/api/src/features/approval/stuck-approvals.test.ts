// CR-139: an approved reply never gets stuck. Drafting moves a draft only
// from the state it read, so a run that loses to an approval leaves it; a
// release whose draft moved on cancels its approval, so the draft can be
// approved again; and a quiet message from the prospect inside the undo
// window (an absence notice) does not hold the reply back.
import type { Id } from "@ce/core/ids";
import { drafts, eq, type ScopedQuery } from "@ce/db";
import { describe, expect, it } from "vitest";
import { cleanAnswer, contextFixture } from "../drafting/fixtures/context.ts";
import { labelAs } from "../drafting/fixtures/drafting.ts";
import { later } from "../inbound/fixtures/inbound.ts";
import { writeRun } from "../drafting/store.ts";
import { approveDraft } from "./approve.ts";
import { AGENT_TEXT, AGENT_WRITER } from "./written.ts";
import {
  approvalContext,
  approvalRows,
  approverFor,
  db,
  draftOf,
  fireAlarm,
  replyTo,
  runHandlers,
  sentReplies,
  untilSent,
  useApproval,
  waitingDraft,
  type WaitingDraft,
} from "./fixtures/approval.ts";

useApproval();

async function approve(replied: WaitingDraft) {
  const context = approvalContext(approverFor(replied.workspaceId));
  return await approveDraft(context, { draftId: replied.draftId, version: replied.version });
}

describe("an approved reply", () => {
  it("CR-139 a drafting run that read the draft before its approval does not overwrite it", async () => {
    const replied = await waitingDraft();
    const { workspaceId } = replied;
    const stale = await draftOf(workspaceId, replied.draftId);
    await approve(replied);
    const database = db();
    const repository = database.forWorkspace(workspaceId);
    const queries: ScopedQuery<unknown>[] = [];
    writeRun(
      repository,
      { add: (query) => queries.push(query), emit: () => undefined },
      {
        existing: stale,
        basis: {
          threadId: stale.threadId as Id<"thr">,
          mailboxId: stale.mailboxId as Id<"mbx">,
          messageId: stale.messageId as Id<"msg">,
          basisAt: stale.basisAt,
          contactId: stale.contactId as Id<"ct"> | null,
          companyId: stale.companyId as Id<"co"> | null,
          intent: stale.intent,
          mode: stale.replyMode,
        },
        context: contextFixture(),
        written: {
          answer: cleanAnswer(),
          failures: [],
          writer: AGENT_WRITER,
          promptVersion: AGENT_TEXT,
        },
        cause: "redraft",
        requestedBy: "system",
        instruction: null,
      },
    );
    await database.batch(queries);
    expect(await draftOf(workspaceId, replied.draftId)).toMatchObject({
      status: "approved",
      version: replied.version,
    });
    expect(await untilSent(replied)).toBe("sent");
  });

  it("CR-139 a release whose draft moved on cancels the approval, so the draft can be approved again", async () => {
    const replied = await waitingDraft();
    const { workspaceId } = replied;
    await approve(replied);
    await runHandlers(workspaceId, ["draft.approved"]);
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(drafts, { status: "needs_approval" }, eq(drafts.id, replied.draftId)),
    ]);
    await fireAlarm(replied.mailbox.mailboxId);
    expect((await approvalRows(workspaceId))[0]?.state).toBe("cancelled");
    await approve(replied);
    expect(await untilSent(replied)).toBe("sent");
  });

  it("CR-139 an absence notice inside the undo window does not hold the reply back", async () => {
    const replied = await waitingDraft();
    await approve(replied);
    later();
    await replyTo(replied.mailbox, replied.cold, "I am away until Monday.", { quote: "" });
    labelAs({ intent: "out_of_office", questions: [], date: "2100-01-11" });
    await runHandlers(replied.workspaceId, ["message.stored"]);
    expect(await untilSent(replied)).toBe("sent");
    expect(await sentReplies(replied.workspaceId)).toHaveLength(1);
  });
});
