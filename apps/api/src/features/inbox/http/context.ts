/**
 * The inbox for one request: who is reading (the visibility resolver's
 * viewer), the database, the mailboxes they may see (cached in KV) and the
 * request's correlation id and logger.
 */
import type { Id } from "@ce/core/ids";
import { inJsonList, mailboxes, type Database } from "@ce/db";
import type { Context } from "hono";
import { createEventRuntime, type EventRuntime } from "../../../events/runtime.ts";
import type { AppEnv } from "../../../http/types.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import type { ReadContext } from "../list.ts";
import { inView, visibleMailboxes, type InboxView, type VisibleMailbox } from "../visible.ts";
import { replaceableClock } from "../../../platform/replaceable.ts";

const clock = replaceableClock();

/** Replaces the inbox's clock in requests; answers the previous one. Tests only. */
export const setInboxClock = clock.replace;

export const inboxNow = (): number => clock.now();

export interface InboxRequest extends ReadContext {
  readonly runtime: EventRuntime;
  /** Every mailbox the viewer may see, with what they may see of each. */
  readonly mailboxes: readonly VisibleMailbox[];
}

export async function inboxOf(c: Context<AppEnv>): Promise<InboxRequest> {
  const viewer = await viewerOf(c);
  const runtime = createEventRuntime(c.env, { now: clock.now });
  return {
    db: runtime.db,
    runtime,
    viewer,
    correlationId: c.get("correlationId"),
    logger: c.get("logger"),
    now: runtime.now,
    mailboxes: await visibleMailboxes(runtime.db, c.env.CACHE, viewer),
  };
}

/** The mailboxes of the chosen view. */
export function chosen(
  request: InboxRequest,
  choice: { view: InboxView; mailboxId?: string | undefined },
): VisibleMailbox[] {
  return inView(request.mailboxes, request.viewer, {
    view: choice.view,
    mailboxId: choice.mailboxId ?? null,
  });
}

/** The mailboxes with their addresses, for `mailbox:` in search. */
export async function withAddresses(
  db: Database,
  workspaceId: Id<"ws">,
  list: readonly VisibleMailbox[],
): Promise<(VisibleMailbox & { address: string })[]> {
  if (list.length === 0) return [];
  const rows = await db.forWorkspace(workspaceId).select(mailboxes, {
    where: inJsonList(
      mailboxes.id,
      list.map((mailbox) => mailbox.id),
    ),
  });
  const addresses = new Map(rows.map((row) => [row.id, row.address]));
  return list.map((mailbox) => ({ ...mailbox, address: addresses.get(mailbox.id) ?? "" }));
}
