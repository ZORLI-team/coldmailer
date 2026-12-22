// @ts-check
/**
 * The prospect's half of the round trip, in their Gmail: find step 1,
 * check what it carries (DKIM over List-Unsubscribe, the Message-ID Gmail
 * kept, inbox or spam), reply in the same thread, and find the approved
 * reply there afterwards.
 */
import { BRAND } from "@ce/brand";
import { addressOf, dkimSignedHeaders, first, messageIds } from "./headers.mjs";

/**
 * @typedef {object} StepOne
 * @property {string} gmailId
 * @property {string} threadId
 * @property {string} messageId
 * @property {string} subject
 * @property {string[]} labelIds
 * @property {Map<string, string[]>} headers
 */

/**
 * Step 1 as the prospect received it, matched on the run's subject and the
 * sender's address (Gmail's own search narrows it first).
 * @param {import("./gmail.mjs").ProspectGmail} gmail
 * @param {{ sender: string, subject: string }} wanted
 * @returns {Promise<StepOne | null>}
 */
export async function findStepOne(gmail, { sender, subject }) {
  const candidates = await gmail.search(`from:${sender} subject:"${subject}"`);
  for (const { id } of candidates) {
    const message = await gmail.message(id);
    const from = addressOf(first(message.headers, "from"));
    if (from !== sender || first(message.headers, "subject") !== subject) continue;
    return {
      gmailId: message.id,
      threadId: message.threadId,
      messageId: first(message.headers, "message-id"),
      subject,
      labelIds: message.labelIds,
      headers: message.headers,
    };
  }
  return null;
}

/**
 * What the delivery checks read from step 1's headers.
 * @param {StepOne} step
 */
export function deliveryFacts(step) {
  const signatures = step.headers.get("dkim-signature") ?? [];
  const signed = signatures.flatMap((signature) => dkimSignedHeaders(signature));
  const results = (step.headers.get("authentication-results") ?? []).join(" ");
  return {
    listUnsubscribe: first(step.headers, "list-unsubscribe") !== "",
    oneClick: /one-click/i.test(first(step.headers, "list-unsubscribe-post")),
    dkimSigned: signatures.length > 0,
    dkimCoversListUnsubscribe:
      signed.includes("list-unsubscribe") && signed.includes("list-unsubscribe-post"),
    dkimPass: /\bdkim=pass\b/i.test(results),
    inInbox: step.labelIds.includes("INBOX"),
    inSpam: step.labelIds.includes("SPAM"),
  };
}

/**
 * The prospect's reply: plainly interested, in step 1's thread.
 * @param {{ prospect: string, sender: string, step: StepOne, runId: string, date: Date }} input
 */
export function interestedReply({ prospect, sender, step, runId, date }) {
  return [
    `From: ${prospect}`,
    `To: ${sender}`,
    `Subject: Re: ${step.subject}`,
    `In-Reply-To: ${step.messageId}`,
    `References: ${step.messageId}`,
    `Date: ${date.toUTCString()}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "",
    "Thanks for getting in touch. This sounds interesting and I would like to learn more.",
    "I am interested, so please send me the details.",
    "",
    `(${BRAND.name} round trip ${runId})`,
    "",
  ].join("\r\n");
}

/**
 * The sender's answer in the prospect's Gmail thread: a message from the
 * sender that replies to the prospect's reply.
 * @param {import("./gmail.mjs").ProspectGmail} gmail
 * @param {{ threadId: string, sender: string, replyMessageId: string }} wanted
 */
export async function findAnswerInThread(gmail, { threadId, sender, replyMessageId }) {
  const messages = await gmail.thread(threadId);
  const answer = messages.find(
    (message) =>
      addressOf(first(message.headers, "from")) === sender &&
      messageIds(first(message.headers, "in-reply-to")).includes(replyMessageId),
  );
  if (answer === undefined) return null;
  return {
    gmailId: answer.id,
    threadId: answer.threadId,
    references: messageIds(first(answer.headers, "references")),
  };
}
