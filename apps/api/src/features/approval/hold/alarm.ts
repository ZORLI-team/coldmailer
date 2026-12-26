/**
 * The coordinator's one alarm, with approved replies (AC-F030-2): the
 * pacing alarm (`objects/mailbox-coordinator/pacing/alarm.ts`, the next
 * token refresh and catch-up sync) also fires for the earliest held reply.
 * An alarm that fired only for replies does not refresh the token early.
 * A release that fails is held again along RETRY_DELAYS_SECONDS; once they
 * run out, the approval fails and the draft waits for its approver again
 * (CR-139), instead of being retried every few seconds for ever.
 */
import { RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  CoordinatorAlarm,
  type AlarmWork,
} from "../../../objects/mailbox-coordinator/pacing/alarm.ts";
import type { PacingState } from "../../../objects/mailbox-coordinator/pacing/state.ts";
import { ReplyHolds, type ReplyHold, type ReplyHoldInput } from "./holds.ts";
import { giveUpHeld, releaseHeld, type ReleaseContext } from "./release.ts";

/** The wait after `failures` releases in a row failed (the last delay repeats). */
function retryMs(failures: number): number {
  const last = RETRY_DELAYS_SECONDS.length - 1;
  const seconds = RETRY_DELAYS_SECONDS[Math.min(failures - 1, last)] ?? RETRY_DELAYS_SECONDS[last];
  return (seconds ?? 1) * MS_PER_SECOND;
}

export interface HoldingWork extends AlarmWork {
  /** A held reply is due. */
  readonly release: boolean;
}

type Cause = { readonly correlationId: string; readonly causationId: null };

export class HoldingAlarm extends CoordinatorAlarm {
  readonly #storage: DurableObjectStorage;
  readonly #holds: ReplyHolds;

  constructor(
    storage: DurableObjectStorage,
    pacing: () => Promise<PacingState | null>,
    tokenEnded: () => Promise<boolean>,
  ) {
    super(storage, pacing, tokenEnded);
    this.#storage = storage;
    this.#holds = new ReplyHolds(storage);
  }

  /** Sets the alarm to the next refresh, catch-up or held reply, whichever comes first. */
  override async arm(): Promise<void> {
    await super.arm();
    const held = await this.#holds.nextAt();
    if (held === null) return;
    const current = await this.#storage.getAlarm();
    if (current === null || held < current) await this.#storage.setAlarm(held);
  }

  override async work(now: number): Promise<HoldingWork> {
    const base = await super.work(now);
    const release = (await this.#holds.due(now)).length > 0;
    if (!release || base.catchUp) return { ...base, release };
    const refreshAt = await this.refreshAt();
    return { ...base, refresh: refreshAt !== null && refreshAt <= now, release };
  }

  async hold(input: ReplyHoldInput): Promise<void> {
    await this.#holds.put(input);
    await this.arm();
  }

  async drop(draftId: string): Promise<void> {
    await this.#holds.drop(draftId);
    await this.arm();
  }

  /** Releases every reply due at `now`, each with a context for its mailbox. */
  async release(
    now: number,
    contextFor: (cause: Cause, mailboxId: Id<"mbx">) => ReleaseContext,
  ): Promise<void> {
    for (const hold of await this.#holds.due(now)) {
      const context = contextFor(
        { correlationId: hold.correlationId, causationId: null },
        hold.mailboxId,
      );
      await this.#releaseOne(context, hold, now);
    }
    await this.arm();
  }

  async #releaseOne(context: ReleaseContext, hold: ReplyHold, now: number): Promise<void> {
    try {
      const released = await releaseHeld(context, hold);
      if (released.outcome === "later") await this.#holds.put({ ...hold, dueAt: released.at });
      else await this.#holds.drop(hold.draftId, hold.approvalId);
    } catch (error) {
      const { code, kind } = toAppError(error);
      const failures = (hold.failures ?? 0) + 1;
      if (failures > RETRY_DELAYS_SECONDS.length && (await this.#giveUp(context, hold))) return;
      context.logger.error("approved reply release failed; held again", { code, kind, failures });
      await this.#holds.put({ ...hold, failures, dueAt: now + retryMs(failures) });
    }
  }

  /** Fails the approval for good; false when even that could not be saved. */
  async #giveUp(context: ReleaseContext, hold: ReplyHold): Promise<boolean> {
    try {
      await giveUpHeld(context, hold);
    } catch (error) {
      const { code, kind } = toAppError(error);
      context.logger.error("approved reply could not be failed; held again", { code, kind });
      return false;
    }
    await this.#holds.drop(hold.draftId, hold.approvalId);
    return true;
  }
}
