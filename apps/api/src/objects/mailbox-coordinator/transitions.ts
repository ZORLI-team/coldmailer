/**
 * The coordinator's state changes and the events each commits with
 * (docs/REFERENCE.md, Token lifecycle). Each answers the new state after its
 * events are committed to the outbox of the mailbox's workspace (one D1
 * batch, with the provider app's failure row when there is one) and sent.
 */
import { TOKEN_REFRESH_DEGRADED_AFTER } from "@ce/core/constants";
import type { EventInput } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import type { ScopedQuery } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { COORDINATOR_EVENTS, healthEvents, mailboxEvent, type Cause } from "./events.ts";
import type { CoordinatorState } from "./state.ts";

export interface TransitionContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly cause: Cause;
}

async function commit(
  context: TransitionContext,
  before: CoordinatorState,
  after: CoordinatorState,
  events: readonly EventInput[],
  queries: readonly ScopedQuery<unknown>[] = [],
): Promise<CoordinatorState> {
  const { runtime, logger, cause } = context;
  const all = [...events, ...healthEvents(runtime, before, after, cause)];
  const uow = runtime.db.forWorkspace(after.workspaceId).unitOfWork();
  for (const query of queries) uow.add(query);
  if (all.length > 0 || queries.length > 0) await commitAndDispatch(runtime, uow, all, logger);
  return after;
}

/** The new access token is in the vault: healthy again, no failures. */
export function succeeded(
  context: TransitionContext,
  state: CoordinatorState,
  refreshed: { expiresAt: number; refreshTokenRotated: boolean },
): Promise<CoordinatorState> {
  const after: CoordinatorState = {
    ...state,
    expiresAt: refreshed.expiresAt,
    health: "healthy",
    failures: 0,
    lastRefreshedAt: context.runtime.now(),
  };
  const event = mailboxEvent(context.runtime, state, context.cause, COORDINATOR_EVENTS.refreshed, {
    providerAppId: state.providerAppId,
    expiresAt: refreshed.expiresAt,
    refreshTokenRotated: refreshed.refreshTokenRotated,
  });
  return commit(context, state, after, [event]);
}

export type FailureReason =
  | "rate_limited"
  | "server_error"
  | "timeout"
  | "invalid_client"
  | "provider_app_unusable"
  | "unavailable";

/**
 * A refresh failed and will be retried. The mailbox shows Degraded after
 * TOKEN_REFRESH_DEGRADED_AFTER failures in a row, or at once when its
 * provider app cannot be used (`degradeNow`). `record` is the provider app's
 * failure row (AC-F017-4), committed in the same batch.
 */
export function failed(
  context: TransitionContext,
  state: CoordinatorState,
  reason: FailureReason,
  options: { degradeNow: boolean; record?: ScopedQuery<unknown> | undefined },
): Promise<CoordinatorState> {
  const failures = state.failures + 1;
  const degraded = options.degradeNow || failures >= TOKEN_REFRESH_DEGRADED_AFTER;
  const after: CoordinatorState = {
    ...state,
    failures,
    health: degraded && state.health === "healthy" ? "degraded" : state.health,
  };
  const event = mailboxEvent(
    context.runtime,
    state,
    context.cause,
    COORDINATOR_EVENTS.refreshFailed,
    { providerAppId: state.providerAppId, reason, failures },
  );
  return commit(
    context,
    state,
    after,
    [event],
    options.record === undefined ? [] : [options.record],
  );
}

/** The refresh token is gone: Reconnect needed, sends paused, no more refreshes. */
export function revoked(
  context: TransitionContext,
  state: CoordinatorState,
  reason: "invalid_grant" | "refresh_token_missing",
): Promise<CoordinatorState> {
  const after: CoordinatorState = { ...state, health: "reconnect_needed", sendsPaused: true };
  const { runtime, cause } = context;
  const events = [
    mailboxEvent(runtime, state, cause, COORDINATOR_EVENTS.revoked, {
      providerAppId: state.providerAppId,
      reason,
    }),
  ];
  if (!state.sendsPaused)
    events.push(
      mailboxEvent(runtime, state, cause, COORDINATOR_EVENTS.paused, {
        reason: "reconnect_needed",
      }),
    );
  return commit(context, state, after, events);
}

/** The workspace is archived (or the mailbox is going): no more refreshes or health checks. */
export function stopped(
  context: TransitionContext,
  state: CoordinatorState,
): Promise<CoordinatorState> {
  return commit(context, state, { ...state, health: "stopped" }, []);
}

/**
 * The owner connected the mailbox again (new tokens are in the vault):
 * healthy, failures cleared, and sends resume if Reconnect needed paused them.
 */
export function reconnected(
  context: TransitionContext,
  state: CoordinatorState,
  next: Pick<
    CoordinatorState,
    "providerAppId" | "providerAppScope" | "provider" | "scopes" | "expiresAt"
  >,
): Promise<CoordinatorState> {
  const after: CoordinatorState = {
    ...state,
    ...next,
    health: "healthy",
    sendsPaused: false,
    failures: 0,
  };
  const events = state.sendsPaused
    ? [
        mailboxEvent(context.runtime, state, context.cause, COORDINATOR_EVENTS.resumed, {
          reason: "reconnected",
        }),
      ]
    : [];
  return commit(context, state, after, events);
}
