/** Error codes of the unified inbox (F-028). */
import { defineErrorCode } from "@ce/core/errors";

export const INBOX_ERRORS = Object.freeze({
  notIndexedYet: defineErrorCode("inbox.not_indexed_yet", {
    kind: "retryable",
    status: 503,
    description: "The inbox has not taken in this change yet; it is tried again.",
  }),
  nothingToLabel: defineErrorCode("inbox.nothing_to_label", {
    kind: "permanent",
    status: 409,
    description: "No reply in this thread was triaged, so there is no label to pick.",
  }),
  agentMayNotResume: defineErrorCode("inbox.agent_may_not_resume", {
    kind: "permanent",
    status: 403,
    description:
      "An agent may not pick a label that lets follow-ups go on (an automatic reply, out of office or not now); a person picks it in the inbox.",
  }),
  notShared: defineErrorCode("inbox.not_shared", {
    kind: "permanent",
    status: 422,
    description:
      "Only a thread of a shared mailbox has an assignee; a private mailbox's threads are its owner's.",
  }),
  assignNotAllowed: defineErrorCode("inbox.assign_not_allowed", {
    kind: "permanent",
    status: 403,
    description:
      "You may take a free thread or give back your own; giving a thread to someone else, or taking one from them, is for Owners and Admins.",
  }),
  assignChanged: defineErrorCode("inbox.assign_changed", {
    kind: "permanent",
    status: 409,
    description:
      "Someone else took or gave this thread a moment ago; look again before changing it.",
  }),
  ticketInvalid: defineErrorCode("inbox.live_ticket_invalid", {
    kind: "permanent",
    status: 401,
    description: "The live updates ticket is unknown or expired; ask for a new one.",
  }),
  upgradeRequired: defineErrorCode("inbox.upgrade_required", {
    kind: "permanent",
    status: 426,
    description: "Live updates are a WebSocket: open this address with a WebSocket upgrade.",
  }),
});
