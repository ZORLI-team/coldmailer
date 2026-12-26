/**
 * The coordinator's pacing (F-021): send slots, the bounce pause and the
 * catch-up schedule, kept in the Durable Object's storage under PACING_KEY.
 * Changes run one at a time (`#serial`), so two calls that wait on D1 never
 * interleave and a pause is committed once.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { MS_PER_DAY } from "@ce/core/time";
import type { TransitionContext } from "../transitions.ts";
import type { Cause } from "../events.ts";
import {
  bounceWindow,
  pause,
  problemWindow,
  recordProblem,
  resume,
  type BounceWindow,
} from "./bounces.ts";
import { caughtUp, runCatchUpSyncs, withCatchUp, type CatchUpAccessToken } from "./catch-up.ts";
import { resolvePolicy, type PacingPolicyInput } from "./policy.ts";
import {
  bounceInputSchema,
  forecastInputSchema,
  pauseInputSchema,
  releaseSlotInputSchema,
  reserveSlotInputSchema,
  resumeInputSchema,
  startSyncInputSchema,
  syncNowInputSchema,
  type BounceInput,
  type ForecastInput,
  type PauseInput,
  type ReleaseSlotInput,
  type ReserveSlotInput,
  type ResumeInput,
  type StartSyncInput,
  type SyncNowInput,
} from "./requests.ts";
import { forecast, type QueueView } from "./forecast.ts";
import { capAt, pruned, release, reserve, type SlotAnswer } from "./slots.ts";
import {
  newPacingState,
  PACING_KEY,
  pacingStateSchema,
  type PacingIdentity,
  type PacingState,
  type PauseReason,
} from "./state.ts";
import { pausedByLimit, pausedByPerson, resumedByPerson } from "./transitions.ts";

export interface PacerHost {
  readonly storage: DurableObjectStorage;
  now(): number;
  /** A number in [0, 1) for the random spacing. */
  random(): number;
  context(cause: Cause, identity: PacingIdentity): TransitionContext;
  /** The coordinator's `accessToken`, for the catch-up's syncs. */
  tokens: TokenSource;
}

/** The coordinator's `accessToken`, as a catch-up's syncs ask it. */
export type TokenSource = (request: {
  correlationId: string;
  rejected: boolean;
}) => ReturnType<CatchUpAccessToken>;

export interface PacingStatus {
  readonly mailboxId: PacingState["mailboxId"];
  readonly workspaceId: PacingState["workspaceId"];
  readonly paused: boolean;
  readonly pausedAt: number | null;
  /** Today's cap (UTC day) on the ramp, and the slots taken today. */
  readonly dailyCap: number;
  readonly slotsToday: number;
  /** What paused it; null while it is not paused. */
  readonly pausedFor: PauseReason | null;
  readonly bounces: BounceWindow;
  /** Sends refused by a spam filter, and reported as spam, in the bounces' window (CR-169). */
  readonly refused: number;
  readonly complaints: number;
  readonly catchUpAt: number | null;
  readonly lastCatchUpAt: number | null;
  readonly stopped: boolean;
}

/** A number in [0, 1) from the platform's random source. */
export function cryptoRandom(): number {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return value / 2 ** 32;
}

export class Pacer {
  readonly #host: PacerHost;
  #queue: Promise<unknown> = Promise.resolve();
  /** Sync runs, one after another: a push during a catch-up waits for it, then reads again. */
  #syncs: Promise<unknown> = Promise.resolve();

  constructor(host: PacerHost) {
    this.#host = host;
  }

  async load(): Promise<PacingState | null> {
    const stored = await this.#host.storage.get(PACING_KEY);
    return stored === undefined
      ? null
      : parseWith(pacingStateSchema, stored, { source: "coordinator pacing state" });
  }

  async save(state: PacingState): Promise<PacingState> {
    await this.#host.storage.put(PACING_KEY, state);
    return state;
  }

  /** The mailbox's pacing state, made on first use; another workspace's mailbox is a conflict. */
  async known(identity: PacingIdentity): Promise<PacingState> {
    const state = (await this.load()) ?? newPacingState(identity);
    if (state.workspaceId !== identity.workspaceId || state.mailboxId !== identity.mailboxId)
      throw new AppError(CORE_ERRORS.conflict, { details: { mailboxId: identity.mailboxId } });
    return state;
  }

  /** Starts the catch-up schedule (a mailbox connected or tracked). */
  startSync(input: StartSyncInput): Promise<PacingState> {
    const identity = parseWith(startSyncInputSchema, input, { source: "coordinator startSync" });
    return this.#serial(async () =>
      this.save(withCatchUp(await this.known(identity), this.#host.now())),
    );
  }

  reserve(input: ReserveSlotInput): Promise<SlotAnswer> {
    const { key, policy, priority, turn, ...identity } = parseWith(reserveSlotInputSchema, input, {
      source: "coordinator reserveSlot",
    });
    const resolved = resolvePolicy(policy);
    return this.#serial(async () => {
      const now = this.#host.now();
      const current = withCatchUp(await this.known(identity), now);
      const random = () => this.#host.random();
      const { state, answer } = reserve(current, key, resolved, now, random, {
        priority: priority ?? "cold",
        turn: turn ?? null,
      });
      await this.save(state);
      return answer;
    });
  }

  release(input: ReleaseSlotInput): Promise<void> {
    const { key } = parseWith(releaseSlotInputSchema, input, { source: "coordinator releaseSlot" });
    return this.#serial(async () => {
      const state = await this.load();
      if (state !== null) await this.save(release(state, key));
    });
  }

  recordBounce(input: BounceInput): Promise<PacingStatus> {
    const { key, kind, policy, correlationId, causationId, ...identity } = parseWith(
      bounceInputSchema,
      input,
      { source: "coordinator recordBounce" },
    );
    const resolved = resolvePolicy(policy);
    return this.#serial(async () => {
      const now = this.#host.now();
      const result = recordProblem(await this.known(identity), kind, key, resolved, now);
      if (result.pause !== null) {
        const cause = { correlationId, causationId: causationId ?? null };
        await pausedByLimit(this.#host.context(cause, identity), identity, result.pause);
      }
      return this.#status(await this.save(result.state), now, policy);
    });
  }

  /** A person paused the mailbox (CR-168); nothing changes when it is paused already. */
  pause(input: PauseInput): Promise<PacingStatus> {
    const { correlationId, causationId, ...identity } = parseWith(pauseInputSchema, input, {
      source: "coordinator pauseSends",
    });
    return this.#serial(async () => {
      const now = this.#host.now();
      const result = pause(await this.known(identity), now);
      if (result.paused) {
        const cause = { correlationId, causationId: causationId ?? null };
        await pausedByPerson(this.#host.context(cause, identity), identity);
      }
      return this.#status(await this.save(result.state), now);
    });
  }

  /** A person resumed the mailbox; nothing changes when it was not paused. */
  resume(input: ResumeInput): Promise<PacingStatus | null> {
    const { correlationId, causationId } = parseWith(resumeInputSchema, input, {
      source: "coordinator resumeSends",
    });
    return this.#serial(async () => {
      const state = await this.load();
      if (state === null) return null;
      const now = this.#host.now();
      const result = resume(state, now);
      if (result.resumed) {
        const cause = { correlationId, causationId: causationId ?? null };
        await resumedByPerson(this.#host.context(cause, state), state);
      }
      return this.#status(await this.save(result.state), now);
    });
  }

  /**
   * Runs the catch-up syncs (outside the slot queue: a slow provider never
   * holds up a slot, but one run at a time), then schedules the next
   * catch-up: CATCHUP_SYNC_MINUTES later, or sooner when a sync polls.
   */
  catchUp(correlationId: string, causationId: Id<"evt"> | null = null): Promise<void> {
    const accessToken: CatchUpAccessToken = (options) =>
      this.#host.tokens({ correlationId, rejected: options?.rejected === true });
    const run = this.#syncs.then(async () => {
      const state = await this.load();
      if (state === null || state.stopped) return;
      const { runtime, logger } = this.#host.context({ correlationId, causationId }, state);
      const { mailboxId, workspaceId } = state;
      const ids = { mailboxId, workspaceId, correlationId, causationId };
      const request = { ...ids, runtime, logger, accessToken };
      const runAgainBy = await runCatchUpSyncs(request);
      await this.#serial(async () => {
        const latest = await this.load();
        if (latest !== null) await this.save(caughtUp(latest, this.#host.now(), runAgainBy));
      });
    });
    this.#syncs = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /** Reads the mailbox now, as a catch-up does (T-031: a push arrived, the mailbox connected). */
  syncNow(input: SyncNowInput): Promise<void> {
    const { correlationId, causationId } = parseWith(syncNowInputSchema, input, {
      source: "coordinator syncNow",
    });
    return this.catchUp(correlationId, causationId ?? null);
  }

  /** No more slots or catch-up syncs. */
  stop(): Promise<void> {
    return this.#serial(async () => {
      const state = await this.load();
      if (state !== null && !state.stopped) await this.save({ ...state, stopped: true });
    });
  }

  async status(policy?: PacingPolicyInput): Promise<PacingStatus | null> {
    const state = await this.load();
    return state === null ? null : this.#status(state, this.#host.now(), policy);
  }

  /** When each email that will ask should go; stores nothing (CR-202). */
  async forecast(input: ForecastInput): Promise<QueueView> {
    const given = parseWith(forecastInputSchema, input, { source: "coordinator forecast" });
    const { coming, policy } = given;
    return forecast(await this.load(), coming, resolvePolicy(policy), this.#host.now());
  }

  #status(state: PacingState, now: number, policy?: PacingPolicyInput): PacingStatus {
    const current = pruned(state, now);
    return {
      mailboxId: state.mailboxId,
      workspaceId: state.workspaceId,
      paused: state.pausedAt !== null,
      pausedAt: state.pausedAt,
      dailyCap: capAt(current, now, resolvePolicy(policy)),
      // The slots counting toward the cap now: the last 24 hours' and those queued.
      slotsToday: current.slots.filter((slot) => slot.at > now - MS_PER_DAY).length,
      pausedFor: state.pausedAt === null ? null : (state.pausedFor ?? "bounce_rate"),
      bounces: bounceWindow(current, now),
      refused: problemWindow(current, "refusal", now).bounced,
      complaints: problemWindow(current, "complaint", now).bounced,
      catchUpAt: state.catchUpAt,
      lastCatchUpAt: state.lastCatchUpAt,
      stopped: state.stopped,
    };
  }

  #serial<Result>(work: () => Promise<Result>): Promise<Result> {
    const run = this.#queue.then(work);
    // The caller gets `run`'s failure; the queue only waits for it to settle.
    this.#queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
