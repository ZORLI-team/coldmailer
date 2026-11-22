/**
 * Approval and sending replies (F-030, built by T-036), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`, which is at its line limit. Payloads
 * carry ids, versions, times and reasons, never the draft's text or the
 * difference (those stay in `draft_versions` and `draft_approvals`).
 * Subject: `draft:<id>`. Topic `send`: approval leads to sending.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";

/** Why a draft was discarded: by a person, or because its recipient is suppressed. */
export const DRAFT_DISCARD_REASONS = Object.freeze(["person", "suppressed", "superseded"] as const);

const ids = {
  draftId: idSchema("drf"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
};
const version = z.number().int().positive();
const time = z.number().int().nonnegative();
const waiting = z.strictObject({
  ...ids,
  version,
  /** The draft's approver (the mailbox's owner), or null when the mailbox has none. */
  approverId: z.string().min(1).nullable(),
  waitingSince: time,
});

export const APPROVAL_EVENTS = Object.freeze({
  /**
   * A person approved `version` of the draft. It is sent at `sendAt`, when
   * the undo window (UNDO_WINDOW_SECONDS) closes, unless it is undone
   * first. `edited` is true when a person's edit is in it. The approval is
   * named by this event's id.
   */
  draftApproved: defineEvent(
    "draft.approved",
    1,
    z.strictObject({ ...ids, version, sendAt: time, edited: z.boolean() }),
    { topic: "send" },
  ),
  /** The draft will never be sent: a person discarded it, or its recipient is suppressed. */
  draftDiscarded: defineEvent(
    "draft.discarded",
    1,
    z.strictObject({
      ...ids,
      version: z.number().int().nonnegative(),
      reason: z.enum(DRAFT_DISCARD_REASONS),
    }),
    { topic: "send" },
  ),
  /**
   * The undo window of approval `approvalId` closed: the mailbox's
   * coordinator released the draft, which is sent now with the key
   * `<draft id>:<version>`.
   */
  draftReleased: defineEvent(
    "draft.released",
    1,
    z.strictObject({ ...ids, version, approvalId: idSchema("evt") }),
    { topic: "send" },
  ),
  /** The draft waited APPROVAL_REMINDER_WORKING_HOURS for approval: remind its approver. */
  draftApprovalReminded: defineEvent("draft.approval_reminded", 1, waiting, { topic: "send" }),
  /** The draft waited APPROVAL_ESCALATE_HOURS for approval: tell the workspace's admins. */
  draftApprovalEscalated: defineEvent("draft.approval_escalated", 1, waiting, { topic: "send" }),
});
