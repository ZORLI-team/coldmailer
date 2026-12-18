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
