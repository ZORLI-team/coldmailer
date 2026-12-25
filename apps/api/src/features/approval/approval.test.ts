// T-036: approving a draft holds it on the mailbox's coordinator for the
// undo window, then sends it in the prospect's thread with `send()`; undo
// gives it back (AC-F030-2), and every sent reply keeps its approver, times
// and the edited-versus-drafted difference (AC-F030-3). Durable Object timer
// tests run the coordinator's alarm with `runDurableObjectAlarm`.
import { UNDO_WINDOW_SECONDS } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import { MS_PER_SECOND } from "@ce/core/time";
import { eq, threads } from "@ce/db";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { consumer } from "../inbound/fixtures/inbound.ts";
import { approveDraft, undoApproval } from "./approve.ts";
import { editDraft } from "./changes.ts";
import {
  alarmOf,
  approvalContext,
  approvalRows,
  approverFor,
  clock,
  db,
  draftOf,
  eventsOfType,
  fireAlarm,
  queues,
  runHandlers,
  sentReplies,
  untilSent,
  useApproval,
  versionRows,
  waitingDraft,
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

describe("approving a draft", () => {
  it("AC-F030-2 approval starts an UNDO_WINDOW_SECONDS timer on the coordinator, then the reply is sent in the thread", async () => {
    const replied = await waitingDraft();
    const context = approvalContext(approverFor(replied.workspaceId));
    const approvedAt = clock.now();
    const { approval } = await approveDraft(context, {
      draftId: replied.draftId,
      version: replied.version,
    });
    expect(approval.sendAt).toBe(approvedAt + UNDO_WINDOW_SECONDS * MS_PER_SECOND);
    expect((await draftOf(replied.workspaceId, replied.draftId)).status).toBe("approved");

    await runHandlers(replied.workspaceId, ["draft.approved"]);
    const alarm = await alarmOf(replied.mailbox.mailboxId);
    expect(alarm).not.toBeNull();
    expect(alarm).toBeLessThanOrEqual(approval.sendAt);
    // Nothing leaves before the window closes.
    expect(await sentReplies(replied.workspaceId)).toEqual([]);

    expect(await untilSent(replied)).toBe("sent");
    const [reply] = await sentReplies(replied.workspaceId);
    expect(reply?.idempotencyKey).toBe(`${replied.draftId}:${String(replied.version)}`);
    expect(reply?.inReplyTo).not.toBeNull();
    expect(reply?.references).toContain(reply?.inReplyTo);
    expect(reply?.subject.startsWith("Re: ")).toBe(true);
    expect(reply?.addresses.to).toHaveLength(1);
    expect(reply?.sentAt).toBeGreaterThanOrEqual(approval.sendAt);
    const [stored] = await approvalRows(replied.workspaceId);
    expect(stored).toMatchObject({ state: "sent", messageId: reply?.id, approvedBy: "usr_owner" });
  });

  it("CR-139 a prospect subject holding {{ is sent as written, not read as a slot", async () => {
    const replied = await waitingDraft();
    const draft = await draftOf(replied.workspaceId, replied.draftId);
    const data = db();
    await data.batch([
      data
        .forWorkspace(replied.workspaceId)
        .update(threads, { subject: "Pricing {{ for Q3" }, eq(threads.id, draft.threadId)),
    ]);
    const context = approvalContext(approverFor(replied.workspaceId));
    await approveDraft(context, { draftId: replied.draftId, version: replied.version });
    await runHandlers(replied.workspaceId, ["draft.approved"]);
    expect(await untilSent(replied)).toBe("sent");
    const [reply] = await sentReplies(replied.workspaceId);
    expect(reply?.subject).toBe("Re: Pricing {{ for Q3");
  });

  it("AC-F030-2 undo inside the window returns the draft to Needs approval and nothing is sent", async () => {
    const replied = await waitingDraft();
    const context = approvalContext(approverFor(replied.workspaceId));
    await approveDraft(context, { draftId: replied.draftId, version: replied.version });
    await runHandlers(replied.workspaceId, ["draft.approved"]);
    clock.advance((UNDO_WINDOW_SECONDS * MS_PER_SECOND) / 2);

    const undone = await undoApproval(context, replied.draftId);
    expect(undone.status).toBe("needs_approval");
    const [approval] = await approvalRows(replied.workspaceId);
    expect(approval).toMatchObject({ state: "undone", undoneBy: "usr_owner" });

    clock.advance(UNDO_WINDOW_SECONDS * MS_PER_SECOND);
    await fireAlarm(replied.mailbox.mailboxId);
    await runHandlers(replied.workspaceId, ["draft.released"]);
    expect(await eventsOfType(replied.workspaceId, ["draft.released"])).toEqual([]);
    expect(await sentReplies(replied.workspaceId)).toEqual([]);
    expect((await draftOf(replied.workspaceId, replied.draftId)).status).toBe("needs_approval");
  });

  it("AC-F030-2 undo after the window closed is refused, and the reply still goes", async () => {
    const replied = await waitingDraft();
    const context = approvalContext(approverFor(replied.workspaceId));
    await approveDraft(context, { draftId: replied.draftId, version: replied.version });
    clock.advance(UNDO_WINDOW_SECONDS * MS_PER_SECOND);
    expect(await codeOf(undoApproval(context, replied.draftId))).toBe("approval.undo_closed");
    expect(await untilSent(replied)).toBe("sent");
  });

  it("AC-F030-3 stores the edited-versus-drafted difference, the approver and the times of a sent reply", async () => {
    const replied = await waitingDraft();
    const context = approvalContext(approverFor(replied.workspaceId));
    const [drafted] = await versionRows(replied.workspaceId, replied.draftId);
    const edited = drafted?.body.replace("Would a short call", "Could a 15-minute call") ?? "";
    const after = await editDraft(context, {
      draftId: replied.draftId,
      version: replied.version,
      body: edited,
    });
    expect(after.version).toBe(replied.version + 1);
    const { approval } = await approveDraft(context, {
      draftId: replied.draftId,
      version: after.version,
    });
    expect(approval.edited).toBe(true);
    expect(approval.draftedVersion).toBe(replied.version);
    expect(
      approval.diff.filter((part) => part.op === "removed").map((part) => part.text.trim()),
    ).toEqual(["Would", "short"]);
    expect(
      approval.diff.filter((part) => part.op === "added").map((part) => part.text.trim()),
    ).toEqual(["Could", "15-minute"]);
    expect(await untilSent({ ...replied, version: after.version })).toBe("sent");
    const [stored] = await approvalRows(replied.workspaceId);
    expect(stored).toMatchObject({
      state: "sent",
      version: after.version,
      draftedVersion: replied.version,
      edited: true,
      approvedBy: "usr_owner",
    });
    expect(stored?.approvedAt).toBeLessThan(stored?.sendAt ?? 0);
    expect(stored?.sentAt).toBeGreaterThanOrEqual(stored?.sendAt ?? Infinity);
    const versions = await versionRows(replied.workspaceId, replied.draftId);
    expect(versions.at(-1)).toMatchObject({ provider: "person", requestedBy: "usr_owner" });
    const [reply] = await sentReplies(replied.workspaceId);
    expect(reply?.idempotencyKey).toBe(`${replied.draftId}:${String(after.version)}`);
  });

  it("AC-F030-3 an approval with no edit stores an unchanged difference", async () => {
    const replied = await waitingDraft();
    const { approval } = await approveDraft(approvalContext(approverFor(replied.workspaceId)), {
      draftId: replied.draftId,
      version: replied.version,
    });
    expect(approval.edited).toBe(false);
    expect(approval.diff.map((part) => part.op)).toEqual(["same"]);
  });

  it("refuses a stale version, a second approval and a draft that is not waiting", async () => {
    const replied = await waitingDraft();
    const context = approvalContext(approverFor(replied.workspaceId));
    const stale = approveDraft(context, { draftId: replied.draftId, version: replied.version + 1 });
    expect(await codeOf(stale)).toBe("approval.version_changed");
    await approveDraft(context, { draftId: replied.draftId, version: replied.version });
    const again = approveDraft(context, { draftId: replied.draftId, version: replied.version });
    expect(await codeOf(again)).toBe("approval.not_waiting");
    expect(await approvalRows(replied.workspaceId)).toHaveLength(1);
  });

  it("CL-EVENT-03 CL-EVENT-04 a redelivered release sends once; events keep the correlation and causation", async () => {
    const replied = await waitingDraft();
    const context = approvalContext(approverFor(replied.workspaceId));
    await approveDraft(context, { draftId: replied.draftId, version: replied.version });
    expect(await untilSent(replied)).toBe("sent");
    const [approved] = await eventsOfType(replied.workspaceId, ["draft.approved"]);
    const released = await eventsOfType(replied.workspaceId, ["draft.released"]);
    expect(approved?.correlationId).toBe(context.correlationId);
    expect(released.every((event) => event.correlationId === context.correlationId)).toBe(true);
    expect(released.every((event) => event.causationId === approved?.id)).toBe(true);
    // The approval and its release delivered again send nothing more.
    expect(released.length).toBeGreaterThan(0);
    const again = queues
      .all()
      .filter((event) => ["draft.approved", "draft.released"].includes(event.type));
    for (const event of again) await deliver(consumer(), event);
    await fireAlarm(replied.mailbox.mailboxId);
    expect(await sentReplies(replied.workspaceId)).toHaveLength(1);
    const [stored] = await approvalRows(replied.workspaceId);
    expect(stored?.state).toBe("sent");
  });
});
