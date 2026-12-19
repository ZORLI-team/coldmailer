/**
 * Approved replies held by the mailbox's coordinator (AC-F030-2): one entry
 * per draft in the object's storage, due when the approval's undo window
 * closes (or when a deferred send may go). Holds are few per mailbox: the
 * replies approved within UNDO_WINDOW_SECONDS, and those waiting for a slot.
 */
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";

const HOLD_PREFIX = "reply_hold:";

export const replyHoldSchema = z.strictObject({
  workspaceId: idSchema("ws"),
  mailboxId: idSchema("mbx"),
  draftId: idSchema("drf"),
  /** The approval (the `evt_` id of its `draft.approved`). */
  approvalId: idSchema("evt"),
  dueAt: z.number().int().nonnegative(),
  correlationId: z.string().min(1).max(200),
  /** Releases that failed in a row (CR-139); absent in a hold stored before. */
  failures: z.number().int().nonnegative().optional(),
});
export type ReplyHold = z.output<typeof replyHoldSchema>;
export type ReplyHoldInput = z.input<typeof replyHoldSchema>;

export class ReplyHolds {
  readonly #storage: DurableObjectStorage;

  constructor(storage: DurableObjectStorage) {
    this.#storage = storage;
  }

  async put(input: ReplyHoldInput): Promise<ReplyHold> {
    const hold = parseWith(replyHoldSchema, input, { source: "reply hold" });
    await this.#storage.put(`${HOLD_PREFIX}${hold.draftId}`, hold);
    return hold;
  }

  /** Drops the draft's hold; only the given approval's when one is named. */
  async drop(draftId: string, approvalId?: string): Promise<boolean> {
    const key = `${HOLD_PREFIX}${draftId}`;
    if (approvalId !== undefined) {
      const stored = await this.#storage.get<ReplyHold>(key);
      if (stored?.approvalId !== approvalId) return false;
    }
    return await this.#storage.delete(key);
  }

  async list(): Promise<ReplyHold[]> {
    const stored = await this.#storage.list({ prefix: HOLD_PREFIX });
    return [...stored.values()].map((value) =>
      parseWith(replyHoldSchema, value, { source: "reply hold" }),
    );
  }

  /** The earliest due time, or null when nothing is held. */
  async nextAt(): Promise<number | null> {
    const times = (await this.list()).map((hold) => hold.dueAt);
    return times.length === 0 ? null : Math.min(...times);
  }

  /** The holds due at `now`, earliest first. */
  async due(now: number): Promise<ReplyHold[]> {
    return (await this.list())
      .filter((hold) => hold.dueAt <= now)
      .sort((a, b) => a.dueAt - b.dueAt);
  }
}
