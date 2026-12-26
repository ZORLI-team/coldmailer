/**
 * Which email a delivery report is about when it does not say (CR-221): some
 * relays replace the Message-ID of the mail they pass on, and some reports
 * name none. The report is then about the last email this mailbox sent to a
 * recipient it names, within BOUNCE_MATCH_DAYS, so a dead address is still
 * suppressed and still counts for the mailbox's bounce rate.
 */
import { BOUNCE_MATCH_DAYS } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";
import type { IngestContext } from "./ingest.ts";
import type { ParsedMail } from "./parse.ts";
import { lastSentTo, messagesByRfcIds } from "./thread-store.ts";

/** The mail, its report naming the stored email it is about when one is found. */
export async function withBouncedMessage(
  context: Pick<IngestContext, "runtime" | "workspaceId" | "mailboxId">,
  mail: ParsedMail,
): Promise<ParsedMail> {
  const { report } = mail;
  if (report === null) return mail;
  const { runtime, workspaceId, mailboxId } = context;
  const workspace = runtime.db.forWorkspace(workspaceId);
  if (report.bouncedMessageId !== null) {
    const named = await messagesByRfcIds(workspace, mailboxId, [report.bouncedMessageId]);
    if (named.length > 0) return mail;
  }
  const addresses = report.recipients.flatMap(({ original, address }) =>
    original === null ? [address] : [original, address],
  );
  const since = runtime.now() - BOUNCE_MATCH_DAYS * MS_PER_DAY;
  const sent = await lastSentTo(workspace, mailboxId, addresses, since);
  return sent === null
    ? mail
    : { ...mail, report: { ...report, bouncedMessageId: sent.rfcMessageId } };
}
