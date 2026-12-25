/**
 * Triage's Workers test harness, on the inbound sync's (local D1 and R2, a
 * fake clock, recording queues, the fake SMTP and IMAP servers and Gmail).
 * No test reaches a real mail host. Fake values only.
 */
import type { Id } from "@ce/core/ids";
import { asc, triageResults } from "@ce/db";
import type { MimeParty } from "@ce/testing/fixtures/mime";
import { gmailReply } from "@ce/testing/fixtures/mime";
import {
  clock,
  db,
  logs,
  queues,
  servers,
  useInbound,
  type ReadableMailbox,
  type SentCold,
} from "../../inbound/fixtures/inbound.ts";

export {
  connectedSmtp,
  eventsOfType,
  later,
  provisionedWorkspace,
  runHandlers,
  sendCold,
  syncedRows,
  threadRows,
  type ReadableMailbox,
  type SentCold,
} from "../../inbound/fixtures/inbound.ts";
export { clock, db, logs, queues, servers };

export const useTriage = useInbound;

export const PROSPECT_NAME = "Priya Shah";

/** The prospect's reply to a cold email, as Gmail sends it, delivered to the mailbox. */
export async function replyTo(
  mailbox: ReadableMailbox,
  cold: SentCold,
  text: string,
  options: { from?: MimeParty; quote?: string } = {},
): Promise<string> {
  const reply = gmailReply({
    from: options.from ?? cold.to,
    to: mailbox.me,
    subject: cold.subject,
    inReplyTo: cold.rfcMessageId,
    text,
    quote: options.quote ?? "Hi Priya, worth a quick look?",
    at: clock.now(),
  });
  await servers.deliver(mailbox.address, reply.raw);
  await mailbox.read();
  return reply.messageId;
}

/** The workspace's triage rows, oldest first. */
export async function triageRows(workspaceId: Id<"ws">) {
  return await db()
    .forWorkspace(workspaceId)
    .select(triageResults, { orderBy: [asc(triageResults.createdAt)] });
}
