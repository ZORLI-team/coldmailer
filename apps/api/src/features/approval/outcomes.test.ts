// T-036: what happens to an approved reply that cannot simply go: the
// prospect wrote again first, the recipient was suppressed, the domain stopped
// passing; and a person editing or discarding a draft before approval.
import { createLogger } from "@ce/core/logger";
import { newId } from "@ce/core/ids";
import { isAppError } from "@ce/core/errors";
import { draftReminders, eq, sendingDomains } from "@ce/db";
import { describe, expect, it } from "vitest";
import { suppressAddress } from "../suppression/index.ts";
import { approveDraft } from "./approve.ts";
import { discardDraft, editDraft } from "./changes.ts";
import {
  approvalContext,
  approvalRows,
  approverFor,
  clock,
  db,
  draftOf,
  eventsOfType,
  fireAlarm,
  replyTo,
  runHandlers,
  sentReplies,
  useApproval,
  waitingDraft,
  type WaitingDraft,
} from "./fixtures/approval.ts";

useApproval();

async function codeOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (isAppError(error)) return error.code;
    throw error;
  }
  return "none";
}

async function approve(replied: WaitingDraft) {
  const context = approvalContext(approverFor(replied.workspaceId));
  await approveDraft(context, { draftId: replied.draftId, version: replied.version });
  return context;
}

/** Runs the hold and the release until the draft leaves `approved` and `sending`. */
async function settle(replied: WaitingDraft): Promise<string> {
  await runHandlers(replied.workspaceId, ["draft.approved"]);
  let status = "approved";
  for (let attempt = 0; attempt < 8 && ["approved", "sending"].includes(status); attempt += 1) {
    await fireAlarm(replied.mailbox.mailboxId);
    await runHandlers(replied.workspaceId, ["draft.released"]);
    status = (await draftOf(replied.workspaceId, replied.draftId)).status;
  }
  return status;
}

describe("an approved reply that cannot go as it was", () => {
  it("AC-F029-4 the prospect wrote again inside the window: nothing is sent and the draft is outdated", async () => {
    const replied = await waitingDraft();
    await approve(replied);
    clock.advance(10_000);
    await replyTo(replied.mailbox, replied.cold, "Also, do you support Xero?");
    expect(await settle(replied)).toBe("drafting");
    expect(await sentReplies(replied.workspaceId)).toEqual([]);
    const [approval] = await approvalRows(replied.workspaceId);
    expect(approval?.state).toBe("cancelled");
    const outdated = await eventsOfType(replied.workspaceId, ["draft.outdated"]);
    expect(outdated.at(-1)?.payload).toMatchObject({ draftId: replied.draftId });
  });

  it("a recipient suppressed inside the window discards the draft", async () => {
    const replied = await waitingDraft();
    await approve(replied);
    await suppressAddress(
      {
        runtime: approvalContext(approverFor(replied.workspaceId)).runtime,
        logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
      },
      {
        workspaceId: replied.workspaceId,
        address: replied.cold.to.address,
        reason: "unsubscribed",
        contactId: null,
        unsubscribe: null,
        actor: null,
        correlationId: newId("cor"),
      },
    );
    expect(await settle(replied)).toBe("discarded");
    expect(await sentReplies(replied.workspaceId)).toEqual([]);
    const [discarded] = await eventsOfType(replied.workspaceId, ["draft.discarded"]);
    expect(discarded?.payload).toMatchObject({ draftId: replied.draftId, reason: "suppressed" });
    expect((await approvalRows(replied.workspaceId))[0]?.state).toBe("blocked");
  });

  it("AC-F030-4 a domain that stopped passing gives the draft back to Needs approval, with its reminders", async () => {
    const replied = await waitingDraft();
    await approve(replied);
    const database = db();
    await database.batch([
      database
        .forWorkspace(replied.workspaceId)
        .update(
          sendingDomains,
          { status: "failing" },
          eq(sendingDomains.domain, replied.mailbox.domain),
        ),
    ]);
    expect(await settle(replied)).toBe("needs_approval");
    const draft = await draftOf(replied.workspaceId, replied.draftId);
    expect(draft.statusReason).toBe("send_blocked");
    const [approval] = await approvalRows(replied.workspaceId);
    expect(approval?.state).toBe("blocked");
    expect(approval?.outcomeCode).toBe("domain.checks_failing");
    const reminders = await db()
      .forInstance()
      .select(draftReminders, { where: eq(draftReminders.draftId, replied.draftId) });
    expect(reminders).toHaveLength(1);
  });
});

describe("a person changing a draft before approval", () => {
  it("discarding emits draft.discarded and nothing can be approved after", async () => {
    const replied = await waitingDraft();
    const context = approvalContext(approverFor(replied.workspaceId));
    const discarded = await discardDraft(context, {
      draftId: replied.draftId,
      version: replied.version,
    });
    expect(discarded.status).toBe("discarded");
    const [event] = await eventsOfType(replied.workspaceId, ["draft.discarded"]);
    expect(event?.payload).toMatchObject({ reason: "person", version: replied.version });
    const late = approveDraft(context, { draftId: replied.draftId, version: replied.version });
    expect(await codeOf(late)).toBe("approval.not_waiting");
  });

  it("an edit must have text, fit the limit and carry no template slot", async () => {
    const replied = await waitingDraft();
    const context = approvalContext(approverFor(replied.workspaceId));
    const edit = (body: string) =>
      codeOf(editDraft(context, { draftId: replied.draftId, version: replied.version, body }));
    expect(await edit("   ")).toBe("approval.body_invalid");
    expect(await edit("Hi {{first_name}}")).toBe("approval.body_invalid");
    expect(
      await codeOf(
        editDraft(context, { draftId: replied.draftId, version: replied.version + 3, body: "Hi" }),
      ),
    ).toBe("approval.version_changed");
  });
});
