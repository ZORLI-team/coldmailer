// @ts-check
/**
 * The dry run's stand-in for what staging does with mail, in place of the
 * sequence Workflow, inbound sync, triage, drafting and the approval sender:
 * it sends step 1 from the sender's fake Gmail account, finds the
 * prospect's reply there, labels it as the scenario says, stops the
 * enrolment, writes a draft and, once approved and the undo window has
 * passed, answers in the sender's Gmail thread. Scripted, not the product's
 * logic: the product's own behaviour is proven by its Workers tests and the
 * stop-on-reply simulation; this proves the harness reads it correctly.
 */
import {
  GMAIL_POLL_SECONDS,
  SEND_SPACING_MIN_SECONDS,
  UNDO_WINDOW_SECONDS,
} from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { roundTripError } from "../lib/errors.mjs";
import { first, headerMap, messageIds } from "../lib/headers.mjs";
import { MS_PER_SECOND } from "../lib/wait.mjs";

/**
 * @typedef {object} Scenario
 * @property {"connected" | "reconnect_needed" | "missing"} mailbox
 * @property {boolean} testMode
 * @property {boolean} footer The workspace has saved its compliance footer.
 * @property {boolean} agentAtWork An agent reads and answers the workspace's replies.
 * @property {string} intent What triage labels the reply.
 * @property {"completed" | "needs_review"} triageStatus
 * @property {boolean} stopsEnrolment
 * @property {boolean} replyInThread The approved reply keeps the thread.
 * @property {boolean} keepsMessageId Gmail keeps the Message-ID the API set.
 * @property {boolean} dkim Step 1 is signed over List-Unsubscribe.
 * @property {boolean} prospectIsTestUser The refresh token is TEST_PROSPECT_EMAIL's.
 */

/** @type {Scenario} */
export const HAPPY_PATH = Object.freeze({
  mailbox: "connected",
  testMode: true,
  footer: true,
  agentAtWork: true,
  intent: "interested",
  triageStatus: "completed",
  stopsEnrolment: true,
  replyInThread: true,
  keepsMessageId: true,
  dkim: true,
  prospectIsTestUser: true,
});

const GMAIL_SEND = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const DRAFTED_REPLY = "Thank you for the reply. Here are the details you asked for.";

/**
 * @param {object} world
 * @param {import("@ce/testing").FakeClock} world.clock
 * @param {import("@ce/testing").FakeGmail} world.gmail
 * @param {import("./staging-state.mjs").StagingState} world.state
 * @param {Scenario} world.scenario
 * @param {string} world.apiUrl
 */
export function createStagingMail({ clock, gmail, state, scenario, apiUrl }) {
  const sender = state.mailbox.address;
  const domain = sender.split("@")[1] ?? "example.test";

  /** @param {string} raw @param {string | undefined} threadId */
  async function sendAsSender(raw, threadId) {
    const { accessToken } = gmail.grant(sender);
    const response = await gmail.fetch(GMAIL_SEND, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        raw: Buffer.from(raw).toString("base64url"),
        ...(threadId ? { threadId } : {}),
      }),
    });
    if (!response.ok)
      throw roundTripError("googleRefused", `the fake Gmail refused a send (${response.status})`);
  }

  /** @param {import("./staging-state.mjs").Enrolment} enrolment */
  async function sendStepOne(enrolment) {
    const sequence = state.sequences.get(enrolment.sequenceId);
    const step = sequence?.steps[0];
    if (sequence === undefined || step === undefined) return;
    const sent = `<${newId("msg")}@${domain}>`;
    const stored = scenario.keepsMessageId ? sent : `<${newId("msg")}@mail.gmail.test>`;
    const signed = "from:to:subject:date:message-id:list-unsubscribe:list-unsubscribe-post";
    const raw = [
      `From: ${sender}`,
      `To: ${enrolment.name ?? "Prospect"} <${enrolment.email}>`,
      `Subject: ${step.subject ?? ""}`,
      `Message-ID: ${sent}`,
      `Date: ${new Date(clock.now()).toUTCString()}`,
      `List-Unsubscribe: <${apiUrl}/u/dry-run-token>`,
      "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
      ...(scenario.dkim
        ? [
            `DKIM-Signature: v=1; a=rsa-sha256; d=${domain}; s=dry; h=${signed}; bh=ZHJ5; b=ZHJ5`,
            `Authentication-Results: mx.google.test; dkim=pass header.i=@${domain}`,
          ]
        : []),
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "",
      step.body.replace("{{first_name}}", "Prospect"),
    ].join("\r\n");
    await sendAsSender(raw, undefined);
    const at = clock.now();
    enrolment.stepsSent = 1;
    enrolment.lastSentAt = at;
    state.addThread({
      enrolment,
      subject: step.subject ?? "",
      sentId: sent,
      storedId: stored,
      at,
      text: step.body,
    });
  }

  /** @type {{ enrolment: import("./staging-state.mjs").Enrolment, at: number }[]} Enrolments a reply paused, and when each stops. */
  let stopping = [];

  /** Replies to a step that reached the sender's fake Gmail inbox, once a poll would have read them. */
  function readReplies() {
    for (const raw of gmail.labelled(sender, "INBOX")) {
      const headers = headerMap(raw);
      const messageId = first(headers, "message-id");
      const arrived = Date.parse(first(headers, "date"));
      if (state.seen.has(messageId) || clock.now() < arrived + GMAIL_POLL_SECONDS * MS_PER_SECOND)
        continue;
      const answering = messageIds(first(headers, "in-reply-to"));
      const thread = [...state.threads.values()].find((entry) => answering.includes(entry.sentId));
      if (thread === undefined) continue;
      state.seen.add(messageId);
      const inbound = state.addInbound(thread, {
        messageId,
        from: first(headers, "from"),
        subject: first(headers, "subject"),
        text: raw
          .split(/\r?\n\r?\n/)
          .slice(1)
          .join("\n\n"),
        at: clock.now(),
      });
      triage(thread, inbound);
    }
  }

  /**
   * @param {import("./staging-state.mjs").Thread} thread
   * @param {import("./staging-state.mjs").Message} inbound
   */
  function triage(thread, inbound) {
    thread.triage = {
      messageId: inbound.id,
      status: scenario.triageStatus,
      intent: scenario.intent,
      confidence: null,
      source: scenario.triageStatus === "completed" ? "agent" : null,
      reviewReason: scenario.triageStatus === "completed" ? null : "person",
      summary: "The prospect would like to learn more.",
      questions: [],
    };
    const enrolment = state.enrolments.get(thread.enrolmentId);
    // As on staging, the reply pauses the enrolment first; the stop lands a moment later.
    if (enrolment !== undefined && scenario.stopsEnrolment) {
      enrolment.status = "paused";
      enrolment.pauseReason = "reply";
      stopping.push({ enrolment, at: clock.now() + GMAIL_POLL_SECONDS * MS_PER_SECOND });
    }
    if (scenario.triageStatus === "completed")
      state.addDraft(thread, {
        inboundId: inbound.id,
        inboundMessageId: inbound.messageId,
        body: DRAFTED_REPLY,
      });
  }

  /** @param {import("./staging-state.mjs").Draft} draft */
  async function sendApproved(draft) {
    const thread = state.threads.get(draft.threadId);
    if (thread === undefined || draft.approval === null) return;
    const inThread = scenario.replyInThread;
    const senderThread = gmail.findByMessageId(sender, draft.inboundMessageId)?.threadId;
    const raw = [
      `From: ${sender}`,
      `To: ${thread.prospect}`,
      `Subject: ${inThread ? `Re: ${thread.subject}` : "Details you asked for"}`,
      `Message-ID: <${newId("msg")}@${domain}>`,
      ...(inThread
        ? [
            `In-Reply-To: ${draft.inboundMessageId}`,
            `References: ${thread.storedId} ${draft.inboundMessageId}`,
          ]
        : []),
      `Date: ${new Date(clock.now()).toUTCString()}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "",
      draft.body,
    ].join("\r\n");
    await sendAsSender(raw, inThread ? senderThread : undefined);
    draft.status = "sent";
    draft.approval.state = "sent";
    draft.approval.sentAt = clock.now();
    draft.approval.messageId = state.addOutbound(thread, draft.body, clock.now());
  }

  return {
    /** Runs whatever is due: steps, reply reads, approved sends. */
    async tick() {
      const due = stopping.filter((entry) => entry.at <= clock.now());
      stopping = stopping.filter((entry) => entry.at > clock.now());
      for (const { enrolment } of due) {
        enrolment.status = "stopped";
        enrolment.pauseReason = null;
        enrolment.stopReason = "replied";
        enrolment.endedAt = clock.now();
      }
      for (const enrolment of state.enrolments.values())
        if (
          enrolment.status === "active" &&
          enrolment.stepsSent === 0 &&
          clock.now() >= enrolment.createdAt + SEND_SPACING_MIN_SECONDS * MS_PER_SECOND
        )
          await sendStepOne(enrolment);
      readReplies();
      for (const draft of state.drafts.values())
        if (draft.approval?.state === "pending" && draft.approval.sendAt <= clock.now())
          await sendApproved(draft);
    },
    /** When an approved draft leaves: after the undo window. */
    sendAt: () => clock.now() + UNDO_WINDOW_SECONDS * MS_PER_SECOND,
  };
}
