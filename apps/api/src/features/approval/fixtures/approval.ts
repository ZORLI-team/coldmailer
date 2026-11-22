/**
 * Approval's Workers test harness, on drafting's (local D1 and R2, a fake
 * clock, recording queues, the fake SMTP and IMAP servers and the fake model
 * server): a prospect's reply drafted and waiting for approval, an approver
 * acting as the mailbox's owner (the harness's mailboxes are shared and
 * owned by `usr_owner`), and the mailbox's coordinator run by
 * `runDurableObjectAlarm`. No test reaches a real mail host or model.
 */
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import { asc, draftApprovals, eq, messages, type Row } from "@ce/db";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { createEventRuntime } from "../../../events/runtime.ts";
import { coordinatorFor } from "../../../objects/mailbox-coordinator/client.ts";
import {
  clock,
  companyFacts,
  db,
  defineSource,
  draftAnswer,
  draftNow,
  draftRows,
  draftWith,
  logs,
  offerFacts,
  queues,
  runHandlers,
  triagedReply,
  type RepliedThread,
} from "../../drafting/fixtures/drafting.ts";
import type { Approver } from "../access.ts";
import type { ApprovalContext } from "../approve.ts";

export {
  clock,
  db,
  draftAnswer,
  draftRows,
  draftWith,
  eventsOfType,
  queues,
  replyTo,
  runHandlers,
  useDrafting as useApproval,
  versionRows,
} from "../../drafting/fixtures/drafting.ts";

/** The harness mailboxes' owner. */
export const OWNER = "usr_owner";

export function approverFor(
  workspaceId: Id<"ws">,
  userId = OWNER,
  options: { approvesShared?: boolean; isAdmin?: boolean } = {},
): Approver {
  return {
    viewer: {
      workspaceId,
      userId,
      isAdmin: options.isAdmin ?? false,
      adminsReadPrivateContent: false,
    },
    approvesShared: options.approvesShared ?? false,
  };
}

export function approvalContext(approver: Approver): ApprovalContext {
  const correlationId = newId("cor");
  return {
    runtime: createEventRuntime(env, {
      now: () => clock.now(),
      producers: queues.producers,
      logSink: (_level, line) => logs.push(line),
    }),
    approver,
    correlationId,
    logger: createLogger({ correlationId, sink: (_level, line) => logs.push(line) }),
  };
}

export interface WaitingDraft extends RepliedThread {
  readonly draftId: string;
  readonly version: number;
}

/** A reply drafted with a checked draft that waits for approval. */
export async function waitingDraft(answer = draftAnswer()): Promise<WaitingDraft> {
  defineSource("offer", offerFacts());
  defineSource("company", companyFacts());
  defineSource("scheduling", { bookingLink: "https://cal.example/sam" });
  defineSource("angle", {
    useCase: "Retainer billing reminders",
    pain: "Two days a month chasing invoices",
  });
  const replied = await triagedReply();
  draftWith(answer);
  await draftNow(replied.workspaceId);
  const [draft] = await draftRows(replied.workspaceId);
  if (draft?.status !== "needs_approval") throw new Error("the draft is not waiting");
  return { ...replied, draftId: draft.id, version: draft.version };
}

export async function draftOf(workspaceId: Id<"ws">, draftId: string) {
  const rows = await draftRows(workspaceId);
  const draft = rows.find((row) => row.id === draftId);
  if (draft === undefined) throw new Error("no such draft");
  return draft;
}

export async function approvalRows(workspaceId: Id<"ws">): Promise<Row<typeof draftApprovals>[]> {
  return await db()
    .forWorkspace(workspaceId)
    .select(draftApprovals, { orderBy: [asc(draftApprovals.approvedAt), asc(draftApprovals.id)] });
}

export function coordinatorOf(mailboxId: Id<"mbx">) {
  return coordinatorFor(env.MAILBOX_COORDINATOR, mailboxId);
}

/** The coordinator's next alarm, or null. */
export async function alarmOf(mailboxId: Id<"mbx">): Promise<number | null> {
  return await runInDurableObject(coordinatorOf(mailboxId), (_instance, state) =>
    state.storage.getAlarm(),
  );
}

/** Moves the clock to the coordinator's alarm (when it is later) and runs it. */
export async function fireAlarm(mailboxId: Id<"mbx">): Promise<void> {
  const at = await alarmOf(mailboxId);
  if (at !== null && at > clock.now()) clock.set(at);
  await runDurableObjectAlarm(coordinatorOf(mailboxId));
}

/**
 * Runs what follows an approval until the reply leaves: the hold, the
 * coordinator's alarm and the send, again while pacing defers it.
 */
export async function untilSent(replied: WaitingDraft, tries = 8): Promise<string> {
  const { workspaceId, mailbox } = replied;
  await runHandlers(workspaceId, ["draft.approved"]);
  let status = "";
  for (let attempt = 0; attempt < tries && status !== "sent"; attempt += 1) {
    await fireAlarm(mailbox.mailboxId);
    await runHandlers(workspaceId, ["draft.released"]);
    status = (await draftOf(workspaceId, replied.draftId)).status;
  }
  return status;
}

/** The workspace's outgoing replies. */
export async function sentReplies(workspaceId: Id<"ws">) {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(messages, { where: eq(messages.purpose, "reply"), orderBy: [asc(messages.createdAt)] });
  return rows;
}
