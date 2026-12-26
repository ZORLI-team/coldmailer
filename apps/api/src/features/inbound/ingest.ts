/**
 * One message read from a mailbox, from raw bytes to a stored message in
 * its thread (F-025):
 *
 * 1. Its headers are read (`parse.ts`); unreadable mail is skipped.
 * 2. A message the mailbox already holds under the same Message-ID (the
 *    same mail delivered or read twice, or the Sent copy of a message the
 *    workspace sent) is a duplicate and changes nothing (AC-F025-4), except
 *    that the Sent copy of a message left `sending` by a crash settles it
 *    `sent` (CR-050, T-053). The row's key
 *    `sync:<mailbox>:<hash of the Message-ID>` is unique in the workspace,
 *    so two readers at once still store it once.
 * 3. The thread matcher places it (AC-F025-2). Unplaced inbox mail is kept
 *    only when its sender is a known contact or from a known company's
 *    domain, and then opens a thread; everything else, and unplaced mail the
 *    mailbox sent, is skipped before anything is stored (AC-F025-1).
 * 4. The raw bytes go to R2 at `raw/<workspace>/<message>.eml`; then the
 *    row, the thread's writes and the events commit in one batch. A delivery
 *    report about a message the workspace sent adds `bounce.detected` for
 *    each recipient it names (AC-F025-3); one that names no Message-ID of
 *    ours is about the last email sent to that recipient (`bounced.ts`).
 *
 * A complaint report is acted on and never stored (`complaint.ts`, CR-169).
 */
import { AppError, isConflict } from "@ce/core/errors";
import type { EventInput } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { FetchedMail } from "@ce/adapters";
import { messages } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { rawKeyOf } from "../send/index.ts";
import { rfcMessageIdOf } from "../send/model.ts";
import { settleStuck } from "../send/stuck.ts";
import { addressHashOf, mailtoUnsubscribeOf } from "../suppression/index.ts";
import { withBouncedMessage } from "./bounced.ts";
import { knownParty, type OutreachDirectory } from "./directory.ts";
import type { BouncedRecipient } from "./dsn.ts";
import { takeComplaint } from "./complaint.ts";
import { INBOUND_ERRORS } from "./errors.ts";
import { bounceDetected, storedEvents, type EventScope } from "./events.ts";
import { isOwnSide } from "./own-side.ts";
import { matchThread, type MatchResult } from "./match.ts";
import { parseMail, type ParsedMail } from "./parse.ts";
import { planThread, type ThreadedMessage } from "./plan.ts";
import { messagesByRfcIds } from "./thread-store.ts";

export interface IngestContext extends EventScope {
  readonly logger: Logger;
  readonly blobs: R2Bucket;
  /** The mailbox's own address, lower case. */
  readonly mailboxAddress: string;
  readonly directory: OutreachDirectory;
}

export type IngestOutcome = "stored" | "duplicate" | "skipped";

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The stored row's key: one row per Message-ID per mailbox. */
export async function syncKeyOf(mailboxId: Id<"mbx">, rfcMessageId: string): Promise<string> {
  return `sync:${mailboxId}:${await sha256(rfcMessageId)}`;
}

function workspaceOf(context: IngestContext) {
  return context.runtime.db.forWorkspace(context.workspaceId);
}

async function isDuplicate(
  context: IngestContext,
  rfcMessageId: string,
  fetched: FetchedMail,
): Promise<boolean> {
  const rows = await messagesByRfcIds(workspaceOf(context), context.mailboxId, [rfcMessageId]);
  const stuck = rows.find((row) => row.direction === "outbound" && row.status === "sending");
  if (stuck !== undefined && fetched.folder === "sent")
    await settleStuck({ ...context, actor: "system" }, stuck, "sent", {
      providerMessageId: fetched.providerMessageId,
      providerThreadId: fetched.providerThreadId,
    });
  return rows.length > 0;
}

function placement(context: IngestContext, mail: ParsedMail, fetched: FetchedMail) {
  const sent = fetched.folder === "sent";
  // A mailto unsubscribe names the email it answers, whichever address sent it (CR-166).
  const unsubscribed = sent ? null : mailtoUnsubscribeOf(mail.subject);
  const references = [
    ...(unsubscribed === null ? [] : [rfcMessageIdOf(unsubscribed, context.mailboxAddress)]),
    ...(mail.report?.bouncedMessageId == null ? [] : [mail.report.bouncedMessageId]),
    ...(mail.inReplyTo === null ? [] : [mail.inReplyTo]),
    ...[...mail.references].reverse(),
  ];
  const counterparts = sent ? [...mail.to, ...mail.cc] : mail.from === null ? [] : [mail.from];
  return matchThread(workspaceOf(context), {
    mailboxId: context.mailboxId,
    references,
    providerThreadId: fetched.providerThreadId,
    subjectKey: mail.subjectKey,
    counterparts: counterparts.filter((address) => address !== context.mailboxAddress),
  });
}

/** Unplaced mail opens a thread only when it comes in from a known contact or company domain. */
async function knownSender(context: IngestContext, mail: ParsedMail, fetched: FetchedMail) {
  if (fetched.folder !== "inbox" || mail.report !== null || mail.from === null) return null;
  if (mail.from === context.mailboxAddress) return null;
  const known = await knownParty(workspaceOf(context), mail.from, context.directory);
  // A coworker copied into one email writes about everything else too (CR-221).
  return known !== null && (await isOwnSide(context, mail.from)) ? null : known;
}

async function bounceEvents(
  context: IngestContext,
  mail: ParsedMail,
  placed: MatchResult,
  messageId: Id<"msg">,
): Promise<EventInput[]> {
  const bounced = placed.referenced.find(
    (row) => row.direction === "outbound" && row.rfcMessageId === mail.report?.bouncedMessageId,
  );
  if (mail.report === null || bounced === undefined) return [];
  // Only someone the bounced message went to: a report naming anyone else is
  // forged or confused, and must not suppress them (CR-139).
  const mailed = new Set(
    [...bounced.addresses.to, ...bounced.addresses.cc].map((address) => address.toLowerCase()),
  );
  // One bounce for each address we wrote to: a forward to several people can fail more than once.
  const failed = new Map<string, BouncedRecipient>();
  for (const recipient of mail.report.recipients) {
    // Forwarded mail fails at another address: the one we wrote to is what bounced (CR-166).
    const address = [recipient.original, recipient.address].find(
      (each) => each !== null && mailed.has(each),
    );
    if (address == null || failed.get(address)?.kind === "hard") continue;
    failed.set(address, { ...recipient, address });
  }
  const events: EventInput[] = [];
  for (const [address, recipient] of failed)
    events.push(
      bounceDetected(
        context,
        { messageId, bouncedMessageId: bounced.id as Id<"msg"> },
        { ...recipient, addressHash: await addressHashOf(address) },
      ),
    );
  return events;
}

async function store(context: IngestContext, fetched: FetchedMail, mail: ParsedMail) {
  const placed = await placement(context, mail, fetched);
  const known = placed.match === null ? await knownSender(context, mail, fetched) : null;
  if (placed.match === null && known === null) return "skipped" as const;
  const { runtime, workspaceId, mailboxId } = context;
  const id = newId("msg");
  const direction = fetched.folder === "sent" ? ("outbound" as const) : ("inbound" as const);
  const at = Date.parse(fetched.receivedAt);
  const threaded: ThreadedMessage = {
    id,
    direction,
    subject: mail.subject,
    providerThreadId: fetched.providerThreadId,
    at,
    from: mail.from,
    to: mail.to,
    cc: mail.cc,
  };
  const workspace = workspaceOf(context);
  const scope = { workspace, mailboxId, mailboxAddress: context.mailboxAddress };
  const plan = await planThread(scope, threaded, placed.match, known);
  const rawKey = rawKeyOf(workspaceId, id);
  await context.blobs.put(rawKey, fetched.raw);
  const uow = workspace.unitOfWork();
  for (const query of plan.queries) uow.add(query);
  uow.add(
    workspace.insert(messages, {
      id,
      mailboxId,
      direction,
      purpose: direction === "outbound" ? "reply" : null,
      status: direction === "outbound" ? "sent" : "received",
      idempotencyKey: await syncKeyOf(mailboxId, mail.rfcMessageId),
      attempts: 0,
      rfcMessageId: mail.rfcMessageId,
      inReplyTo: mail.inReplyTo,
      references: [...mail.references],
      providerMessageId: fetched.providerMessageId,
      providerThreadId: fetched.providerThreadId,
      threadId: plan.threadId,
      templateId: null,
      subject: mail.subject,
      fromAddress: mail.from ?? "",
      addresses: { to: [...mail.to], cc: [...mail.cc], replyTo: [...mail.replyTo] },
      rawKey,
      // Their clock may be wrong, and the newest message decides who writes next (CR-221).
      sentAt: direction === "inbound" ? at : (mail.date ?? at),
      failureCode: null,
      requestedBy: null,
    }),
  );
  const bounce = mail.report !== null;
  const events = [
    ...storedEvents(context, { id, direction, bounce }, plan),
    ...(await bounceEvents(context, mail, placed, id)),
  ];
  try {
    await commitAndDispatch(runtime, uow, events, context.logger);
    return "stored" as const;
  } catch (error) {
    await context.blobs.delete(rawKey);
    throw error;
  }
}

/** Reads, places and stores one fetched message; says what became of it. */
export async function ingest(context: IngestContext, fetched: FetchedMail): Promise<IngestOutcome> {
  const parsed = await parseMail(fetched.raw, context.logger);
  if (parsed === null) return "skipped";
  const mail = await withBouncedMessage(context, parsed);
  if (mail.complaint !== null && fetched.folder !== "sent") {
    await takeComplaint(context, mail.complaint);
    return "skipped";
  }
  for (let attempt = 1; ; attempt += 1) {
    if (await isDuplicate(context, mail.rfcMessageId, fetched)) return "duplicate";
    try {
      return await store(context, fetched, mail);
    } catch (error) {
      // Another reader stored the message, its thread or a participant first: look again once.
      if (!isConflict(error)) throw error;
      if (attempt > 1) throw new AppError(INBOUND_ERRORS.storeConflict, { cause: error });
    }
  }
}
