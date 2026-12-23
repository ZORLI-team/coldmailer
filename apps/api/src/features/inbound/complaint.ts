/**
 * Acting on a complaint report (CR-169): `complaint.received` for the person
 * who marked one of the workspace's emails as spam. The report may arrive in
 * any of the workspace's mailboxes, as one address can take the reports of
 * several domains. Its email must be one the workspace sent, and the person
 * someone it went to, so a forged report can suppress no one else. When the
 * provider hides who complained, or names a forwarding address, it is known
 * only if the email went to one person. The report itself is not stored: it
 * is not part of a conversation.
 */
import type { Id } from "@ce/core/ids";
import { and, eq, messages, type Row } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { isKept, problemKeyOf } from "../deliverability/store.ts";
import { addressHashOf } from "../suppression/index.ts";
import type { ComplaintReport } from "./arf.ts";
import { complaintReceived } from "./events.ts";
import type { IngestContext } from "./ingest.ts";

function complainersAmong(
  message: Row<typeof messages>,
  recipients: readonly string[],
): readonly string[] {
  const mailed = [
    ...new Set(
      [...message.addresses.to, ...message.addresses.cc].map((address) => address.toLowerCase()),
    ),
  ];
  const named = mailed.filter((address) => recipients.includes(address));
  return named.length > 0 || mailed.length > 1 ? named : mailed;
}

export async function takeComplaint(
  context: IngestContext,
  report: ComplaintReport,
): Promise<void> {
  const { runtime, workspaceId, logger } = context;
  const { feedbackType, complainedMessageId } = report;
  if (feedbackType === null) return;
  if (complainedMessageId === null) {
    logger.warn("spam report skipped: it names no message");
    return;
  }
  const workspace = runtime.db.forWorkspace(workspaceId);
  const [message] = await workspace.select(messages, {
    where: and(eq(messages.rfcMessageId, complainedMessageId), eq(messages.direction, "outbound")),
    limit: 1,
  });
  if (message === undefined) {
    logger.info("spam report skipped: the workspace did not send its message");
    return;
  }
  const complainers = complainersAmong(message, report.recipients);
  if (complainers.length === 0)
    logger.warn("spam report skipped: who complained is not known", { messageId: message.id });
  const events = [];
  for (const address of complainers) {
    const recipientHash = await addressHashOf(address);
    // Read again after a failed run, the report changes nothing.
    if (await isKept(workspace, problemKeyOf(message.id, recipientHash, "complained"))) continue;
    events.push(
      complaintReceived(context, {
        complainedMessageId: message.id as Id<"msg">,
        mailboxId: message.mailboxId as Id<"mbx">,
        feedbackType,
        recipientHash,
      }),
    );
  }
  if (events.length > 0) await commitAndDispatch(runtime, workspace.unitOfWork(), events, logger);
}
