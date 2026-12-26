// @ts-check
/**
 * What the dry run's stand-in for staging remembers, shaped as the API
 * answers it (apps/api/openapi.json): one sender mailbox, the test mode
 * setting, sequences, enrolments, threads with their messages and triage,
 * and drafts with their approval.
 */
import { newId } from "@ce/core/ids";

/** @param {number} status @param {string} code @param {string} message */
export function failure(status, code, message) {
  const kind = status >= 500 ? "retryable" : "permanent";
  return {
    status,
    body: { error: { code, kind, message, details: {}, correlationId: newId("cor") } },
  };
}

/**
 * @typedef {{ id: string, direction: "inbound" | "outbound", from: string, to: string[], cc: string[],
 *   subject: string, sentAt: number | null, text: string | null, messageId: string }} Message
 * @typedef {{ id: string, sequenceId: string, sequenceVersion: number, mailboxId: string, email: string,
 *   name: string | null, timeZone: string, status: "active" | "paused" | "stopped" | "completed",
 *   pauseReason: null, resumeAt: null, stopReason: "replied" | null, stepsSent: number,
 *   lastSentAt: number | null, createdAt: number, endedAt: number | null, needsALook: boolean, heldBy: null, nextAt: number | null }} Enrolment
 * @typedef {{ messageId: string, status: "completed" | "needs_review", intent: string | null,
 *   confidence: number | null, source: "agent" | null, reviewReason: string | null, summary: string | null,
 *   questions: string[] }} Triage
 * @typedef {{ id: string, enrolmentId: string, subject: string, prospect: string, sentId: string,
 *   storedId: string, messages: Message[], triage: Triage | null }} Thread
 * @typedef {{ id: string, state: "pending" | "sent", version: number, draftedVersion: number,
 *   edited: boolean, diff: never[], approvedBy: string, approvedAt: number, sendAt: number,
 *   undoneBy: null, undoneAt: null, sentAt: number | null, messageId: string | null,
 *   outcomeCode: null }} Approval
 * @typedef {{ id: string, threadId: string, inboundId: string, inboundMessageId: string, intent: string,
 *   status: "needs_approval" | "approved" | "sent", version: number, body: string,
 *   approval: Approval | null, updatedAt: number }} Draft
 * @typedef {{ id: string, name: string, version: number, stepsVersion: number,
 *   steps: { position: number, delayDays: number, subject: string | null, body: string }[],
 *   createdAt: number, updatedAt: number }} Sequence
 */

/**
 * @param {{ sender: string, now: () => number }} input
 */
export function createStagingState({ sender, now }) {
  const mailbox = { id: newId("mbx"), address: sender, connectedAt: now() };
  /** @type {Map<string, Sequence>} */
  const sequences = new Map();
  /** @type {Map<string, Enrolment>} */
  const enrolments = new Map();
  /** @type {Map<string, Thread>} */
  const threads = new Map();
  /** @type {Map<string, Draft>} */
  const drafts = new Map();

  return {
    mailbox,
    testMode: { value: { enabled: false, mailboxIds: /** @type {string[]} */ ([]) }, version: 0 },
    sequences,
    enrolments,
    threads,
    drafts,
    /** Message-IDs of replies already read. */
    seen: new Set(),
    /**
     * @param {{ enrolment: Enrolment, subject: string, sentId: string, storedId: string, at: number, text: string }} input
     */
    addThread({ enrolment, subject, sentId, storedId, at, text }) {
      /** @type {Thread} */
      const thread = {
        id: newId("thr"),
        enrolmentId: enrolment.id,
        subject,
        prospect: enrolment.email,
        sentId,
        storedId,
        messages: [],
        triage: null,
      };
      thread.messages.push({
        id: newId("msg"),
        direction: "outbound",
        from: sender,
        to: [enrolment.email],
        cc: [],
        subject,
        sentAt: at,
        text,
        messageId: storedId,
      });
      threads.set(thread.id, thread);
      return thread;
    },
    /**
     * @param {Thread} thread
     * @param {{ messageId: string, from: string, subject: string, text: string, at: number }} input
     */
    addInbound(thread, input) {
      /** @type {Message} */
      const message = {
        id: newId("msg"),
        direction: "inbound",
        from: input.from,
        to: [sender],
        cc: [],
        subject: input.subject,
        sentAt: input.at,
        text: input.text,
        messageId: input.messageId,
      };
      thread.messages.push(message);
      return message;
    },
    /** @param {Thread} thread @param {string} text @param {number} at */
    addOutbound(thread, text, at) {
      const id = newId("msg");
      thread.messages.push({
        id,
        direction: "outbound",
        from: sender,
        to: [thread.prospect],
        cc: [],
        subject: `Re: ${thread.subject}`,
        sentAt: at,
        text,
        messageId: id,
      });
      return id;
    },
    /** @param {Thread} thread @param {{ inboundId: string, inboundMessageId: string, body: string }} input */
    addDraft(thread, input) {
      /** @type {Draft} */
      const draft = {
        id: newId("drf"),
        threadId: thread.id,
        intent: thread.triage?.intent ?? "interested",
        status: "needs_approval",
        version: 1,
        approval: null,
        updatedAt: now(),
        ...input,
      };
      drafts.set(draft.id, draft);
      return draft;
    },
  };
}

/** @typedef {ReturnType<typeof createStagingState>} StagingState */

/**
 * @param {StagingState} state
 * @param {Thread} thread
 */
export function threadAnswer(state, thread) {
  const last = thread.messages.at(-1);
  const inbound = thread.messages.filter((message) => message.direction === "inbound").at(-1);
  return {
    id: thread.id,
    mailboxId: state.mailbox.id,
    subject: thread.subject,
    participants: [state.mailbox.address, thread.prospect],
    contactId: null,
    companyId: null,
    lastActivityAt: last?.sentAt ?? 0,
    lastInboundAt: inbound?.sentAt ?? null,
    lastDirection: last?.direction ?? null,
    messageCount: thread.messages.length,
    intent: thread.triage?.intent ?? null,
    triageStatus: thread.triage?.status ?? null,
    needsReply: last?.direction === "inbound",
    assignedTo: null,
    reply: null,
  };
}

/**
 * @param {StagingState} state
 * @param {Draft} draft
 */
export function draftAnswer(state, draft) {
  return {
    id: draft.id,
    threadId: draft.threadId,
    mailboxId: state.mailbox.id,
    messageId: draft.inboundId,
    holding: false,
    rewriting: null,
    intent: draft.intent,
    replyMode: "full",
    status: draft.status,
    statusReason: null,
    version: draft.version,
    failedChecks: [],
    body: draft.body,
    details: {
      language: "en",
      nextStep: "Send the details.",
      questions: [],
      claims: [],
      unanswerable: [],
      sources: {},
    },
    nudge: false,
    drafted: { version: 1, body: draft.body },
    approval: draft.approval,
    canApprove: draft.status === "needs_approval",
    updatedAt: draft.updatedAt,
  };
}
