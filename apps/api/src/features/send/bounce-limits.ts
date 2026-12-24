/**
 * A mailbox's own bounce limits (CR-183): the bounce rate and the fewest
 * bounces that pause it, in place of the workspace's `sending` setting. A
 * field that is null follows the workspace. The rate never goes past the
 * instance's limit, also when the instance tightened it after the save.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { eq, mailboxBounceLimits, type Database, type Row } from "@ce/db";
import { MAILBOXES_MAX } from "@ce/core/constants";
import type { EventRuntime } from "../../events/runtime.ts";
import type { PacingPolicyInput } from "../../objects/mailbox-coordinator/index.ts";
import { sendingPolicy, type SendingPolicy } from "./settings.ts";

export interface BounceLimits {
  readonly pauseRate: number | null;
  readonly pauseMin: number | null;
}

export function bounceLimitsOf(row: Row<typeof mailboxBounceLimits> | undefined): BounceLimits {
  return { pauseRate: row?.pauseRate ?? null, pauseMin: row?.pauseMin ?? null };
}

/** The own limits of every mailbox of the workspace that has any. */
export async function everyBounceLimits(
  db: Database,
  workspaceId: Id<"ws">,
): Promise<ReadonlyMap<string, BounceLimits>> {
  const rows = await db
    .forWorkspace(workspaceId)
    .select(mailboxBounceLimits, { limit: MAILBOXES_MAX });
  return new Map(rows.map((row) => [row.mailboxId, bounceLimitsOf(row)]));
}

/** The workspace's pacing with the mailbox's own bounce limits over it. */
export function withBounceLimits(
  policy: Pick<SendingPolicy, "pacing" | "highestBounceRate">,
  own: BounceLimits,
): PacingPolicyInput {
  return {
    ...policy.pacing,
    ...(own.pauseRate === null
      ? {}
      : { bouncePauseRate: Math.min(own.pauseRate, policy.highestBounceRate) }),
    ...(own.pauseMin === null ? {} : { bouncePauseMin: own.pauseMin }),
  };
}

/** The pacing policy a bounce of the mailbox is judged by. */
export async function mailboxPacing(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
): Promise<PacingPolicyInput> {
  const [policy, [row]] = await Promise.all([
    sendingPolicy(runtime, logger, workspaceId),
    runtime.db.forWorkspace(workspaceId).select(mailboxBounceLimits, {
      where: eq(mailboxBounceLimits.mailboxId, mailboxId),
      limit: 1,
    }),
  ]);
  return withBounceLimits(policy, bounceLimitsOf(row));
}
