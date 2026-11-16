/**
 * What the simulation left in storage, read back to check it independently
 * of its own records: every step message the send interface stored (its
 * idempotency key is `<enrolment>:<position>`), every reply the inbound
 * sync stored (out-of-office auto-replies apart), and what the fake mail
 * host received.
 */
import { messages } from "@ce/db";
import { db, servers } from "../../../src/features/sequences/fixtures/sequences.ts";
import type { StoredReply, StoredStep } from "./invariants.ts";
import type { ReplyRecord } from "./simulation.ts";
import type { World } from "./world.ts";

const STEP_KEY = /^(enr_[0-9A-Z]+):(\d+)$/;

export interface StoredMail {
  readonly steps: readonly StoredStep[];
  readonly replies: readonly StoredReply[];
  /** Out-of-office auto-replies stored. */
  readonly away: number;
  /** Messages the fake mail host accepted from the simulated mailboxes. */
  readonly submissions: number;
}

export async function storedMail(
  world: World,
  replies: readonly ReplyRecord[],
): Promise<StoredMail> {
  const workspaces = [...new Set(world.enrollments.map((each) => each.workspaceId))];
  const replyThreads = new Map<string, string>(
    replies.map((reply) => [reply.threadId, reply.enrollment]),
  );
  const awayIds = new Set<string>(
    replies.filter((reply) => reply.outOfOffice).map((reply) => reply.messageId),
  );
  let away = 0;
  const steps: StoredStep[] = [];
  const stored: StoredReply[] = [];
  for (const workspaceId of workspaces) {
    const rows = await db().forWorkspace(workspaceId).select(messages);
    for (const row of rows) {
      if (row.direction === "outbound") {
        const key = STEP_KEY.exec(row.idempotencyKey ?? "");
        if (key?.[1] !== undefined && row.status === "sent")
          steps.push({ enrollment: key[1], position: Number(key[2]), createdAt: row.createdAt });
      } else {
        const enrollment = row.threadId === null ? undefined : replyThreads.get(row.threadId);
        if (enrollment === undefined) continue;
        if (awayIds.has(row.id)) away += 1;
        else stored.push({ enrollment, createdAt: row.createdAt });
      }
    }
  }
  const submissions = world.mailboxes.reduce(
    (count, mailbox) => count + servers.submissions(mailbox.address).length,
    0,
  );
  return { steps, replies: stored, away, submissions };
}
