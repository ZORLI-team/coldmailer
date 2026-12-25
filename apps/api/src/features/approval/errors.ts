/** Error codes of approving and sending replies (F-030). */
import { defineErrorCode } from "@ce/core/errors";

export const APPROVAL_ERRORS = Object.freeze({
  notAllowed: defineErrorCode("approval.not_allowed", {
    kind: "permanent",
    status: 403,
    description:
      "Only the mailbox's owner may act on a draft in a private mailbox; in a shared one, its owner, admins and reviewers.",
  }),
  notWaiting: defineErrorCode("approval.not_waiting", {
    kind: "permanent",
    status: 409,
    description:
      "The draft is not in a state that allows this: it is being written, already approved, sent or discarded.",
  }),
  versionChanged: defineErrorCode("approval.version_changed", {
    kind: "permanent",
    status: 409,
    description: "The draft changed since you opened it; open it again and retry.",
  }),
  undoClosed: defineErrorCode("approval.undo_closed", {
    kind: "permanent",
    status: 409,
    description: "The undo window closed: the reply is being sent or was sent.",
  }),
  bodyInvalid: defineErrorCode("approval.body_invalid", {
    kind: "permanent",
    status: 400,
    description:
      "The reply's text is empty, too long, or contains `{{`, which replies cannot carry.",
  }),
  sendInProgress: defineErrorCode("approval.send_in_progress", {
    kind: "retryable",
    status: 503,
    description: "The approved reply is being sent by another attempt; it is checked again.",
  }),
  sendFailed: defineErrorCode("approval.send_failed", {
    kind: "retryable",
    status: 503,
    description: "The mail provider failed to take the approved reply; it is tried again.",
  }),
  textNeeded: defineErrorCode("approval.text_needed", {
    kind: "permanent",
    status: 409,
    description:
      "This workspace's agents write its replies: read the thread, write the text yourself and send it as `body`.",
  }),
  draftOpen: defineErrorCode("approval.draft_open", {
    kind: "permanent",
    status: 409,
    description:
      "The thread already has an open reply draft (`details.draftId`): read it and change that one.",
  }),
  nothingToAnswer: defineErrorCode("approval.nothing_to_answer", {
    kind: "permanent",
    status: 409,
    description:
      "The thread has no message from the prospect with a label yet: wait for triage, or pick its intent.",
  }),
  threadClosed: defineErrorCode("approval.thread_closed", {
    kind: "permanent",
    status: 409,
    description:
      "The prospect's newest message closes the thread (not interested, unsubscribe or a bounce): nothing may be sent.",
  }),
  automaticReply: defineErrorCode("approval.automatic_reply", {
    kind: "permanent",
    status: 409,
    description:
      "The prospect's newest message is an automatic reply (out of office or an auto-responder): a reply would go to a machine.",
  }),
  alreadyAnswered: defineErrorCode("approval.already_answered", {
    kind: "permanent",
    status: 409,
    description:
      "The prospect's newest message already had a reply draft, sent or discarded; a new one waits for their next message.",
  }),
});
