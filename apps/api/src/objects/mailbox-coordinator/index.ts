/**
 * MailboxCoordinator (F-021): one Durable Object per mailbox, named by its
 * id, that owns the mailbox's tokens, lifecycle and health
 * (docs/ARCHITECTURE.md). Calls reach it one at a time per mailbox; a
 * refresh in progress is shared by every caller that needs it.
 * - `track` (T-023, at connect and reconnect) records the issuing provider
 *   app and the access token's expiry; the tokens are saved in the vault first.
 * - `accessToken` answers a valid access token for sync and send, refreshing
 *   it first near expiry or after a 401 (`rejected`).
 * - The alarm refreshes ahead of expiry and retries failures; it also runs the
 *   catch-up sync (`pacing/`, T-027), which `syncNow` runs at once (T-031).
 * - `stop` ends refreshes, slots and catch-ups for good (`workspace.archived`).
 */
import { AppError, CORE_ERRORS, toAppError } from "@ce/core/errors";
import { newId, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { DurableObject } from "cloudflare:workers";
import type { WorkerBindings } from "../../config/env.ts";
import { createEventRuntime, loggerFor } from "../../events/runtime.ts";
import { createVault, type VaultEnv } from "../../platform/vault/index.ts";
import type { CoordinatorBindings } from "./client.ts";
import type { Cause } from "./events.ts";
import { coordinatorOverrides } from "./overrides.ts";
import {
  CoordinatorAlarm,
  cryptoRandom,
  Pacer,
  type BounceInput,
  type PacingPolicyInput,
  type PacingStatus,
  type ReleaseSlotInput,
  type ReserveSlotInput,
  type ResumeInput,
  type ReserveSlotAnswer,
  type StartSyncInput,
  type SyncNowInput,
} from "./pacing/index.ts";
import { refreshCredential, type RefreshContext } from "./refresh.ts";
import { tokenRefreshers } from "./refresher.ts";
import { isRefreshDue, nextRefreshAt } from "./schedule.ts";
import {
  coordinatorStateSchema,
  STATE_KEY,
  trackInputSchema,
  type CoordinatorState,
  type CoordinatorStatus,
  type TrackInput,
} from "./state.ts";
import { readMailboxToken } from "./tokens.ts";
import { reconnected, stopped } from "./transitions.ts";

export type CoordinatorEnv = WorkerBindings & CoordinatorBindings & VaultEnv;

export type AccessTokenAnswer =
  | { readonly ok: true; readonly accessToken: string; readonly expiresAt: number }
  | {
      readonly ok: false;
      readonly reason: "not_tracked" | "reconnect_needed" | "stopped" | "refresh_failed";
    };

export interface AccessTokenRequest {
  /** The provider just refused the current token (a 401): refresh now. */
  readonly rejected?: boolean;
  readonly correlationId?: string;
}

/** Why the coordinator no longer refreshes, or null while it does. */
function endedBy(state: CoordinatorState): "reconnect_needed" | "stopped" | null {
  return state.health === "reconnect_needed" || state.health === "stopped" ? state.health : null;
}

export class MailboxCoordinator extends DurableObject<CoordinatorEnv> {
  #refreshing: Promise<CoordinatorState | null> | null = null;
  readonly #pacer = new Pacer({
    storage: this.ctx.storage,
    now: () => this.#now(),
    random: cryptoRandom,
    context: (cause, identity) => this.#context(cause, identity.mailboxId),
    tokens: (request) => this.accessToken(request),
  });
  readonly #alarm = new CoordinatorAlarm(
    this.ctx.storage,
    () => this.#pacer.load(),
    () => this.#ended(),
  );

  /** Starts (connect) or resumes (reconnect) refreshing for the mailbox. */
  async track(input: TrackInput): Promise<CoordinatorStatus> {
    const parsed = parseWith(trackInputSchema, input, { source: "coordinator track" });
    const { correlationId, ...fields } = parsed;
    const existing = await this.#load();
    if (existing !== null && existing.workspaceId !== fields.workspaceId)
      throw new AppError(CORE_ERRORS.conflict, { details: { mailboxId: fields.mailboxId } });
    await this.#pacer.startSync({ mailboxId: fields.mailboxId, workspaceId: fields.workspaceId });
    const context = this.#context({ correlationId, causationId: null }, fields.mailboxId);
    const state =
      existing === null
        ? {
            ...fields,
            health: "healthy" as const,
            sendsPaused: false,
            failures: 0,
            lastRefreshedAt: null,
          }
        : await reconnected(context, existing, fields);
    return this.#status(await this.#save(state, context.runtime.now()));
  }

  /** The mailbox's health and refresh schedule, or null when it is not tracked. */
  async status(): Promise<CoordinatorStatus | null> {
    const state = await this.#load();
    return state === null ? null : this.#status(state);
  }

  async accessToken(request: AccessTokenRequest = {}): Promise<AccessTokenAnswer> {
    let state = await this.#load();
    if (state === null) return { ok: false, reason: "not_tracked" };
    const ended = endedBy(state);
    if (ended !== null) return { ok: false, reason: ended };
    const now = this.#now();
    if (request.rejected === true || isRefreshDue(state, now)) {
      state = await this.#refreshOnce({
        correlationId: request.correlationId ?? newId("cor"),
        causationId: null,
      });
      if (state === null) return { ok: false, reason: "not_tracked" };
      const endedNow = endedBy(state);
      if (endedNow !== null) return { ok: false, reason: endedNow };
      if (state.failures > 0) return { ok: false, reason: "refresh_failed" };
    }
    const context = this.#context(
      { correlationId: newId("cor"), causationId: null },
      state.mailboxId,
    );
    const vault = context.vault.forWorkspace(state.workspaceId);
    const token = await readMailboxToken(vault, state.mailboxId, "accessToken");
    if (token === null) return { ok: false, reason: "refresh_failed" };
    return { ok: true, accessToken: token.reveal(), expiresAt: state.expiresAt };
  }

  /** No more refreshes or health checks (the workspace was archived). */
  async stop(cause: Cause): Promise<CoordinatorStatus | null> {
    await this.#pacer.stop();
    const state = await this.#load();
    if (state === null) return await this.#alarm.arm().then(() => null);
    if (state.health === "stopped") return this.#status(state);
    const context = this.#context(cause, state.mailboxId);
    return this.#status(await this.#save(await stopped(context, state), context.runtime.now()));
  }

  /** The next send slot (AC-F021-2); refused while sends are paused or the cap is reached. */
  async reserveSlot(input: ReserveSlotInput): Promise<ReserveSlotAnswer> {
    const state = await this.#load();
    const ended = state === null ? null : endedBy(state);
    if (ended !== null) return { ok: false, reason: ended };
    if (state?.sendsPaused === true) return { ok: false, reason: "paused" };
    const answer = await this.#pacer.reserve(input);
    await this.#alarm.arm();
    return answer;
  }

  async releaseSlot(input: ReleaseSlotInput): Promise<void> {
    await this.#pacer.release(input);
  }

  /** A send from the mailbox bounced (AC-F021-3). */
  recordBounce(input: BounceInput): Promise<PacingStatus> {
    return this.#pacer.recordBounce(input);
  }

  resumeSends(input: ResumeInput): Promise<PacingStatus | null> {
    return this.#pacer.resume(input);
  }

  pacing(policy?: PacingPolicyInput): Promise<PacingStatus | null> {
    return this.#pacer.status(policy);
  }

  /** Starts the catch-up sync of a mailbox that is not tracked for tokens (AC-F021-4). */
  async startSync(input: StartSyncInput): Promise<PacingStatus | null> {
    await this.#pacer.startSync(input);
    await this.#alarm.arm();
    return this.#pacer.status();
  }

  /** Reads the mailbox now with the catch-up syncs (a push, a connect); one read at a time. */
  async syncNow(input: SyncNowInput): Promise<PacingStatus | null> {
    if (!(await this.#ended())) await this.#pacer.syncNow(input);
    await this.#alarm.arm();
    return this.#pacer.status();
  }

  override async alarm(): Promise<void> {
    const work = await this.#alarm.work(this.#now());
    const correlationId = newId("cor");
    if (work.refresh) await this.#refreshOnce({ correlationId, causationId: null });
    if (work.catchUp && !(await this.#ended())) await this.#pacer.catchUp(correlationId);
    await this.#alarm.arm();
  }

  async #ended(): Promise<boolean> {
    const state = await this.#load();
    return state !== null && endedBy(state) !== null;
  }

  #refreshOnce(cause: Cause): Promise<CoordinatorState | null> {
    this.#refreshing ??= (async () => {
      try {
        const state = await this.#load();
        if (state === null || endedBy(state) !== null) return state;
        const context = this.#context(cause, state.mailboxId);
        try {
          const next = await refreshCredential(context, state);
          return await this.#save(next, context.runtime.now());
        } catch (error) {
          const { code, kind } = toAppError(error);
          context.logger.error("token refresh stopped on an error", { code, kind });
          throw error;
        }
      } finally {
        this.#refreshing = null;
      }
    })();
    return this.#refreshing;
  }

  #now(): number {
    return (coordinatorOverrides().now ?? Date.now)();
  }

  #context(cause: Cause, mailboxId: Id<"mbx">): RefreshContext {
    const overrides = coordinatorOverrides();
    const now = overrides.now ?? Date.now;
    const runtime = createEventRuntime(this.env, { ...overrides.runtime, now });
    const masterKey = overrides.masterKey ?? this.env.MASTER_KEY;
    return {
      runtime,
      cause,
      logger: loggerFor(runtime, cause.correlationId, { mailboxId }),
      vault: createVault({ db: runtime.db, env: { MASTER_KEY: masterKey }, now }),
      refreshers: tokenRefreshers,
    };
  }

  async #load(): Promise<CoordinatorState | null> {
    const stored = await this.ctx.storage.get(STATE_KEY);
    return stored === undefined
      ? null
      : parseWith(coordinatorStateSchema, stored, { source: "coordinator state" });
  }

  async #save(state: CoordinatorState, now: number): Promise<CoordinatorState> {
    await this.ctx.storage.put(STATE_KEY, state);
    await this.#alarm.setRefreshAt(nextRefreshAt(state, now));
    return state;
  }

  async #status(state: CoordinatorState): Promise<CoordinatorStatus> {
    return {
      mailboxId: state.mailboxId,
      workspaceId: state.workspaceId,
      providerAppId: state.providerAppId,
      expiresAt: state.expiresAt,
      health: state.health,
      sendsPaused: state.sendsPaused,
      failures: state.failures,
      nextRefreshAt: await this.#alarm.refreshAt(),
    };
  }
}

export { ARCHIVED_HANDLER, coordinatorArchiver, workspaceMailboxes } from "./archive.ts";
export type { MailboxLister, WorkspaceMailboxes } from "./archive.ts";
export { coordinatorFor, type CoordinatorBindings } from "./client.ts";
export { COORDINATOR_EVENTS } from "./events.ts";
export {
  catchUpSyncs,
  type BounceInput,
  type CatchUpRequest,
  type CatchUpSync,
  type PacingPolicyInput,
  type PacingStatus,
  type ReserveSlotAnswer,
  type ReserveSlotInput,
  type SlotAnswer,
} from "./pacing/index.ts";
export { setCoordinatorOverrides, type CoordinatorOverrides } from "./overrides.ts";
export {
  tokenRefreshers,
  type RefreshOutcome,
  type RefreshRequest,
  type TokenRefresher,
} from "./refresher.ts";
export {
  MAILBOX_HEALTHS,
  type CoordinatorStatus,
  type MailboxHealth,
  type TrackInput,
} from "./state.ts";
export { COORDINATOR_ACTOR, mailboxTokenNames, saveMailboxTokens } from "./tokens.ts";
