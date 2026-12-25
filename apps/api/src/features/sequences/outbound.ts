/**
 * The email a sequence step sends (F-032): the first email with the
 * campaign's A/B subject, a follow-up as a reply in the first email's
 * thread (AC-F032-4), each with its footer.
 */
import type { Id } from "@ce/core/ids";
import { and, eq, isNull, mailboxes, threads, type CampaignFooter, type Database } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import type { Turn } from "../../objects/mailbox-coordinator/index.ts";
import type { OutboundMessage } from "../send/index.ts";
import { campaignSubject, type CampaignRow } from "./campaign.ts";
import { workspaceOf, type EnrollmentRow, type StepRow } from "./store.ts";

/** The data slot a follow-up's subject is filled from: the first email's subject as sent. */
export const THREAD_SUBJECT_SLOT = "thread_subject";
const FOLLOW_UP_SUBJECT = `Re: {{${THREAD_SUBJECT_SLOT}}}`;

interface Sending {
  readonly runtime: EventRuntime;
  readonly correlationId: string;
}

async function threadIdOf(runtime: EventRuntime, row: EnrollmentRow): Promise<Id<"thr"> | null> {
  if (row.firstMessageId === null) return null;
  const [thread] = await runtime.db.forWorkspace(workspaceOf(row)).select(threads, {
    where: eq(threads.originMessageId, row.firstMessageId),
    limit: 1,
  });
  return (thread?.id ?? null) as Id<"thr"> | null;
}

export async function messageOf(
  context: Sending,
  row: EnrollmentRow,
  step: StepRow,
  campaign: CampaignRow | null,
  workspaceFooter: CampaignFooter | null,
  turn: Turn,
): Promise<OutboundMessage> {
  const first = row.stepsSent === 0;
  const lastRfcId = row.rfcMessageIds.at(-1) ?? null;
  // A campaign's footer, else the workspace's (CR-123, FLOW-2).
  const footer = campaign?.footer ?? workspaceFooter;
  return {
    workspaceId: workspaceOf(row),
    mailboxId: row.mailboxId,
    idempotencyKey: `${row.id}:${step.position}`,
    purpose: "cold",
    turn,
    firstEmail: first,
    to: [{ address: row.address, name: row.name }],
    template: {
      kind: "inline",
      subject: first
        ? (campaignSubject(campaign, row.id) ?? step.subject ?? "")
        : FOLLOW_UP_SUBJECT,
      body: step.body,
    },
    values: {
      data: { ...row.values.data, [THREAD_SUBJECT_SLOT]: row.threadSubject },
      ai: row.values.ai,
    },
    thread: first
      ? null
      : {
          threadId: await threadIdOf(context.runtime, row),
          inReplyTo: lastRfcId,
          references: row.rfcMessageIds,
          providerThreadId: row.providerThreadId,
        },
    footer,
    senderUserId: row.enrolledBy,
    actor: "system",
    correlationId: context.correlationId,
  };
}

/** Whether the enrolment's mailbox was removed (or never existed). */
export async function mailboxRemoved(db: Database, row: EnrollmentRow): Promise<boolean> {
  const [mailbox] = await db.forWorkspace(workspaceOf(row)).select(mailboxes, {
    where: and(eq(mailboxes.id, row.mailboxId), isNull(mailboxes.removedAt)),
    limit: 1,
  });
  return mailbox === undefined;
}
