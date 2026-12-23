/**
 * Sending yourself a test email (CR-163): a short check of the mailbox, or
 * one email of a sequence exactly as `compose` builds it (its slots filled,
 * the workspace's footer and the signature below it), to the signed-in
 * person's own address and no one else: the request cannot name a recipient.
 *
 * With a contact, the slots take that contact's own values and their first
 * email's text; without one, sample values, and a slot only research can
 * fill shows its name in brackets. It is not outreach, so it is not stored
 * as a message, opens no thread, counts in no result, carries no unsubscribe
 * link and no tracking. It is still an email from the mailbox: it takes a
 * slot under the mailbox's daily cap and spacing, a paused mailbox sends
 * none, and the recipient allowlist and the suppression list hold.
 */
import { MAIL_ERRORS, type OutgoingMail } from "@ce/adapters";
import { BRAND } from "@ce/brand";
import { AppError, isAppError, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { slotsOf } from "@ce/core/templates";
import { parseWith } from "@ce/core/validation";
import { companies, contacts, eq, type CampaignFooter } from "@ce/db";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { dataValuesOf } from "../angles/index.ts";
import { reviewableAngle, slotTextsOf } from "../review/index.ts";
import { checkSendable } from "../send/checks.ts";
import { compose } from "../send/compose.ts";
import { deliver } from "../send/deliver.ts";
import {
  outboundMessageSchema,
  sendingPolicy,
  type OutboundMessage,
  type SendContext,
} from "../send/index.ts";
import { openMailbox } from "../send/mailbox-adapter.ts";
import { rfcMessageIdOf } from "../send/model.ts";
import { mailNetwork } from "../send/network.ts";
import { sequenceDefinition, workspaceFooter } from "../sequences/index.ts";
import { mailboxFor, type Member } from "./access.ts";
import { MAILBOX_TOOL_ERRORS } from "./errors.ts";

export interface TestEmailInput {
  readonly mailboxId: Id<"mbx">;
  /** The sequence to take an email from, and which (1 is the first); none sends the mailbox check. */
  readonly sequenceId?: string | undefined;
  readonly position?: number | undefined;
  /** Whose values fill the slots; sample values when left out. */
  readonly contactId?: string | undefined;
}

export interface TestEmailSent {
  readonly to: string;
  readonly from: string;
  readonly subject: string;
  readonly text: string;
}

type SlotTexts = Record<string, string | null>;

interface Values {
  readonly data: SlotTexts;
  readonly ai: Readonly<SlotTexts>;
}

const SAMPLE: Values = Object.freeze({
  data: dataValuesOf({
    contact: { name: "Alex Sample", firstName: "Alex" },
    company: { name: "Sample Company", domain: "company.example" },
  }),
  ai: {},
});

const TEST_PREFIX = "[Test] ";
/** A test unsubscribes nobody, so its footer shows where the link goes (CR-164). */
const NO_UNSUBSCRIBE_LINK = "[unsubscribe link]";

/** The contact's own values, and the text of their first email's AI slots. */
async function valuesOf(context: SendContext, member: Member, contactId: string): Promise<Values> {
  const { db } = context.runtime;
  // Answers 404 for a contact whose persona the member may not see, or that has no first email.
  const angle = await reviewableAngle(db, member, contactId);
  const workspace = db.forWorkspace(member.workspaceId);
  const [[contact], [company]] = await Promise.all([
    workspace.select(contacts, { where: eq(contacts.id, contactId), limit: 1 }),
    workspace.select(companies, { where: eq(companies.id, angle.companyId), limit: 1 }),
  ]);
  return {
    data: dataValuesOf({
      contact: { name: contact?.name ?? null, firstName: contact?.firstName ?? null },
      company: { name: company?.name ?? null, domain: company?.domain ?? "" },
    }),
    ai: slotTextsOf(angle),
  };
}

/** Every slot of the email given something to show: its value, else its name in brackets. */
function filled(texts: readonly string[], values: Values): { data: SlotTexts; ai: SlotTexts } {
  const data = { ...values.data };
  const ai = { ...values.ai };
  for (const slot of slotsOf(...texts)) {
    const known = slot.kind === "ai" ? ai : data;
    if ((known[slot.name] ?? "") !== "" || !slot.required) continue;
    known[slot.name] =
      slot.kind === "ai" ? `[${slot.name}: written for each contact]` : `[${slot.name}]`;
  }
  return { data, ai };
}

interface Content {
  readonly subject: string;
  readonly body: string;
  readonly values: { data: SlotTexts; ai: SlotTexts };
  readonly footer: CampaignFooter | null;
}

async function contentOf(
  context: SendContext,
  member: Member,
  input: TestEmailInput,
  from: string,
): Promise<Content> {
  if (input.sequenceId === undefined)
    return {
      subject: `${BRAND.name} can send from this mailbox`,
      body: `This is a test you asked for. It was sent from ${from}, so this mailbox is connected and can send.\n\nIf you saved a signature, it is below, as your emails will show it.`,
      values: { data: {}, ai: {} },
      footer: null,
    };
  const { steps } = await sequenceDefinition(context.runtime, member.workspaceId, input.sequenceId);
  const position = input.position ?? 1;
  const step = steps[position - 1];
  if (step === undefined)
    throw new AppError(MAILBOX_TOOL_ERRORS.noStep, {
      details: { position, emails: steps.length },
    });
  const first = steps[0]?.subject ?? "";
  const subject = position === 1 ? first : `Re: ${first}`;
  const values =
    input.contactId === undefined ? SAMPLE : await valuesOf(context, member, input.contactId);
  return {
    subject,
    body: step.body,
    values: filled([subject, step.body], values),
    footer: await workspaceFooter(context.runtime, context.logger, member.workspaceId),
  };
}

/** Takes the mailbox's next slot if it is free now; otherwise gives it back and says when. */
async function takeSlot(context: SendContext, member: Member, mailboxId: Id<"mbx">, key: string) {
  const { runtime, logger } = context;
  const coordinator = coordinatorFor(context.coordinators, mailboxId);
  const { pacing } = await sendingPolicy(runtime, logger, member.workspaceId);
  const slot = await coordinator.reserveSlot({
    mailboxId,
    workspaceId: member.workspaceId,
    key,
    policy: pacing,
    priority: "reply",
  });
  if (slot.ok && slot.at <= runtime.now()) return coordinator;
  if (slot.ok) await coordinator.releaseSlot({ key });
  if (slot.ok || slot.reason === "daily_cap")
    throw new AppError(MAILBOX_TOOL_ERRORS.wait, {
      details: { retryAt: new Date(slot.ok ? slot.at : slot.retryAt).toISOString() },
    });
  throw new AppError(MAILBOX_TOOL_ERRORS.mailboxPaused, { details: { reason: slot.reason } });
}

/** Sends the test to `address`, the member's own; answers what was sent. */
export async function sendTestEmail(
  context: SendContext,
  member: Member & { readonly address: string },
  input: TestEmailInput,
  correlationId: Id<"cor">,
): Promise<TestEmailSent> {
  const { runtime, logger } = context;
  const { db } = runtime;
  const { mailboxId } = input;
  const address = member.address.trim();
  if (address === "") throw new AppError(MAILBOX_TOOL_ERRORS.noAddress);
  const used = await mailboxFor(db, member, mailboxId);
  const content = await contentOf(context, member, input, used.row.address);
  const messageId = runtime.newId("msg");
  const key = `test:${messageId}`;
  const outbound: OutboundMessage = {
    workspaceId: member.workspaceId,
    mailboxId,
    idempotencyKey: key,
    // Checked and paced as a reply: any connected mailbox on a passing domain, one person reading it.
    purpose: "reply",
    firstEmail: input.sequenceId !== undefined && (input.position ?? 1) === 1,
    to: [{ address }],
    template: { kind: "inline", subject: content.subject, body: content.body },
    values: content.values,
    thread: { inReplyTo: null, references: [], providerThreadId: null },
    footer: content.footer,
    senderUserId: member.userId,
    actor: member.userId,
    correlationId,
  };
  const message = parseWith(outboundMessageSchema, outbound, { source: "test email" });
  // The recipient allowlist, the mailbox, its domain and the suppression list, as every send.
  const mailbox = await checkSendable(runtime, logger, message, context.recipientAllowlist);
  const { lint } = await sendingPolicy(runtime, logger, member.workspaceId);
  const composed = await compose(db, message, lint, () => Promise.resolve(NO_UNSUBSCRIBE_LINK));
  const mail: OutgoingMail = {
    messageId: rfcMessageIdOf(messageId, mailbox.address),
    from: { address: mailbox.address, name: mailbox.displayName },
    to: message.to,
    cc: [],
    subject: `${TEST_PREFIX}${composed.subject}`,
    text: composed.text,
    html: null,
    headers: {},
    inReplyTo: null,
    references: [],
    providerThreadId: null,
  };

  const coordinator = await takeSlot(context, member, mailboxId, key);
  try {
    const opened = await openMailbox(
      {
        db,
        vault: context.vault,
        coordinators: context.coordinators,
        network: context.network ?? mailNetwork(),
        now: runtime.now,
        correlationId,
      },
      {
        id: mailboxId,
        workspaceId: member.workspaceId,
        address: mailbox.address,
        provider: mailbox.provider,
      },
    );
    try {
      await deliver(opened, mail, logger);
    } finally {
      await opened.adapter.close();
    }
  } catch (error) {
    // A slot is given back only when the mail did not leave; after the hand over it may have.
    if (!isAppError(error) || error.code !== MAIL_ERRORS.outcomeUnknown.code)
      await coordinator.releaseSlot({ key });
    logger.warn("test email not sent", { mailboxId, code: toAppError(error).code });
    throw error;
  }
  logger.info("test email sent", { mailboxId, sequence: input.sequenceId !== undefined });
  return { to: address, from: mailbox.address, subject: mail.subject, text: composed.text };
}
