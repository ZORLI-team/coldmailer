/**
 * Stuck sends (CR-049, CR-050, CR-056; T-053 step 7). A crash between
 * claiming a message (`sending`) and the provider's answer leaves the row
 * `sending`, and it is never sent again automatically: a message sent twice
 * is worse than one never sent. After SEND_STUCK_MINUTES such a message is
 * stuck and shows as Needs a look (on its thread, and on its enrolment or
 * draft through its idempotency key) until:
 *
 * - the inbound sync reads its copy in the mailbox's Sent folder (by its
 *   Message-ID): it is settled `sent` with the copy's provider ids; or
 * - a person marks it sent or failed (`POST /v1/sends/{id}/settle`).
 *
 * Settling commits with `message.sent` (so it is threaded like any sent
 * message) or `send.failed` (code `send.marked_failed`, not retryable), each
 * with `settled`, on which the reply's approval or the sequence it belongs to
 * is finished too (CR-220). `send()` never sends a message marked failed again.
 */
import { SEND_STUCK_MINUTES } from "@ce/core/constants";
import { AppError, defineErrorCode } from "@ce/core/errors";
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_MINUTE } from "@ce/core/time";
import { and, eq, inJsonList, lte, messages, type Database, type Row } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";

type MessageRow = Row<typeof messages>;

export const MARKED_FAILED = "send.marked_failed";

export const STUCK_ERRORS = Object.freeze({
  notStuck: defineErrorCode("send.not_stuck", {
    kind: "permanent",
    status: 409,
    description:
      "This message is not stuck: it was sent or failed already, or it is still within its first minutes of sending.",
  }),
  notFound: defineErrorCode("send.message_not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such sent message in this workspace.",
  }),
});

/**
 * Whether a message is stuck at `now`: sending for SEND_STUCK_MINUTES since
 * it was last claimed (`updatedAt`), not since it was first written, so a
 * retry claimed a moment ago is not stuck (CR-139).
 */
export function isStuck(row: Pick<MessageRow, "status" | "updatedAt">, now: number): boolean {
  return row.status === "sending" && row.updatedAt <= now - SEND_STUCK_MINUTES * MS_PER_MINUTE;
}

const stuckWhere = (now: number) =>
  and(
    eq(messages.status, "sending"),
    lte(messages.updatedAt, now - SEND_STUCK_MINUTES * MS_PER_MINUTE),
  );

/** The stuck messages among these idempotency keys (an enrolment's `<id>:<position>`, a draft's `<id>:<version>`). */
export async function stuckByKeys(
  db: Database,
  workspaceId: Id<"ws">,
  keys: readonly string[],
  now: number,
): Promise<MessageRow[]> {
  if (keys.length === 0) return [];
  return await db.forWorkspace(workspaceId).select(messages, {
    where: and(inJsonList(messages.idempotencyKey, [...keys]), stuckWhere(now)),
  });
}

/** The stuck messages of a thread. */
export async function stuckInThread(
  db: Database,
  workspaceId: Id<"ws">,
  threadId: string,
  now: number,
): Promise<MessageRow[]> {
  return await db.forWorkspace(workspaceId).select(messages, {
    where: and(eq(messages.threadId, threadId), stuckWhere(now)),
  });
}

export interface Settling {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly actor: string;
  readonly correlationId: string;
}

function settledEvent(context: Settling, row: MessageRow, outcome: "sent" | "failed"): EventInput {
  const base = { messageId: row.id, mailboxId: row.mailboxId };
  return createEvent(
    getEvent(outcome === "sent" ? "message.sent" : "send.failed", 1),
    {
      workspaceId: row.workspaceId as Id<"ws">,
      subject: `message:${row.id}`,
      actor: context.actor,
      correlationId: context.correlationId,
      causationId: null,
      payload:
        outcome === "sent"
          ? { ...base, purpose: row.purpose ?? "cold", threadId: row.threadId, settled: true }
          : {
              ...base,
              code: MARKED_FAILED,
              retryable: false,
              attempt: Math.max(row.attempts, 1),
              settled: true,
            },
    },
    { newId: context.runtime.newId, now: context.runtime.now },
  );
}

/**
 * Settles a message left `sending`: `sent` (with what the Sent copy says,
 * when the sync found it) or `failed`. Only a stuck message is settled by a
 * person; the sync settles any `sending` row whose copy it reads.
 */
export async function settleStuck(
  context: Settling,
  row: MessageRow,
  outcome: "sent" | "failed",
  copy: { providerMessageId: string | null; providerThreadId: string | null } | null = null,
): Promise<MessageRow> {
  const { runtime } = context;
  const now = runtime.now();
  // Read again: one settled or claimed again since the caller read it is not settled twice (CR-139).
  const [fresh] = await runtime.db.forWorkspace(row.workspaceId as Id<"ws">).select(messages, {
    where: eq(messages.id, row.id),
    limit: 1,
  });
  if (fresh?.status !== "sending" || (copy === null && !isStuck(fresh, now)))
    throw new AppError(STUCK_ERRORS.notStuck);
  const changes =
    outcome === "sent"
      ? {
          status: "sent" as const,
          sentAt: now,
          failureCode: null,
          ...(copy === null ? {} : copy),
        }
      : { status: "failed" as const, failureCode: MARKED_FAILED };
  const workspace = runtime.db.forWorkspace(row.workspaceId as Id<"ws">);
  const uow = workspace
    .unitOfWork()
    .add(
      workspace.update(
        messages,
        changes,
        and(eq(messages.id, row.id), eq(messages.status, "sending")),
      ),
    );
  await commitAndDispatch(runtime, uow, [settledEvent(context, row, outcome)], context.logger);
  context.logger.info("stuck message settled", { messageId: row.id, outcome });
  return { ...row, ...changes };
}
