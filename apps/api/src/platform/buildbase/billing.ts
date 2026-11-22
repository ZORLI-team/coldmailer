/**
 * The facade's billing calls (docs/ARCHITECTURE.md, Platform facade:
 * `credits.reserve/settle`; F-050): BuildBase's credit holds, a workspace's
 * plan (its composed entitlement) and claims on a plan's limits, made with
 * the SDK's `BuildBase().withSession(id)` on the service credential's session
 * (AC-F011-3: the session the org API token was exchanged for; CR-116), on
 * the routes under `/api/v1/public/workspaces/{id}` the HTTP API reference
 * lists:
 *
 * - `credits/reserve`, `credits/holds/{hold}/settle` and `.../release`
 *   (`credits.reserve`, `settle`, `release`; 402 INSUFFICIENT_CREDITS, 409
 *   HOLD_NOT_OPEN);
 * - `subscription` (`subscription.get`): its `entitlement`'s features and limits;
 * - `limits/{slug}/claim` and `.../release` (`workspaces.limits.claim`,
 *   `release`; 402 PLAN_LIMIT_REACHED).
 *
 * The reads (the subscription, a limit) answered the exchanged session on
 * the live server (2026-11-21); the writes are not tried there (they would
 * spend credits), and match the reference's methods and bodies. Every reserve
 * carries an idempotency key from the unit of work, so a retry answers the
 * same hold. A 401 is `buildbase.api_token_refused`; no answer, a 5xx or an
 * answer we cannot read is `dependency.unavailable`. Nothing is logged here.
 */
import { z } from "zod";
import type { Fetch } from "../../observability/index.ts";
import {
  buildBaseClient,
  enveloped,
  parsed,
  statusOf,
  unavailable,
  type BuildBaseServer,
} from "./http.ts";
import { serviceCallRefused, type ServiceSession } from "./service-session.ts";

const STATUS_UNAUTHORIZED = 401;
const STATUS_PAYMENT_REQUIRED = 402;
const STATUS_NOT_FOUND = 404;
const STATUS_CONFLICT = 409;

const holdAnswer = enveloped(
  z.object({ holdId: z.string().min(1), amount: z.number(), status: z.string() }),
);
const entitlementAnswer = enveloped(
  z.object({
    entitlement: z
      .object({
        planSlug: z.string().nullable(),
        features: z.record(z.string(), z.boolean()).default({}),
        limits: z.record(z.string(), z.number()).default({}),
      })
      .nullish(),
  }),
);

/** A hold BuildBase opened (or answered again for the same key). */
export interface CreditHold {
  readonly holdId: string;
  readonly amount: number;
  readonly status: string;
}

/** Not enough credits for the hold: what is available. */
export interface CreditsShort {
  readonly short: true;
  readonly available: number | null;
}

export interface ReserveRequest {
  readonly amount: number;
  readonly ttlSeconds: number;
  readonly description: string;
  /** From the unit of work, so a retry answers the same hold. */
  readonly idempotencyKey: string;
}

/** What a workspace's plan entitles it to. */
export interface PlanEntitlement {
  /** Null when no subscription entitles the workspace. */
  readonly planSlug: string | null;
  readonly features: Readonly<Record<string, boolean>>;
  /** Limit slug to ceiling; `-1` is unlimited. */
  readonly limits: Readonly<Record<string, number>>;
}

export interface BuildBaseBilling {
  reserve(workspaceId: string, request: ReserveRequest): Promise<CreditHold | CreditsShort>;
  /**
   * Closes the hold at `amount`; when the extra is not there, at what it
   * holds. One already closed is left as it is.
   */
  settle(workspaceId: string, hold: CreditHold, amount: number): Promise<void>;
  /** Gives the hold back whole; one already closed is left as it is. */
  release(workspaceId: string, holdId: string): Promise<void>;
  entitlement(workspaceId: string): Promise<PlanEntitlement>;
  /** Holds `resourceId` against the limit; false when the plan has no room. */
  claim(workspaceId: string, slug: string, resourceId: string): Promise<boolean>;
  /** Gives the resource back; one not held is fine. */
  releaseClaim(workspaceId: string, slug: string, resourceId: string): Promise<void>;
}

export interface BuildBaseBillingOptions {
  readonly server: Pick<BuildBaseServer, "serverUrl" | "orgId">;
  /** The service credential (the org API token), never a person's session. */
  readonly service: () => Promise<ServiceSession>;
  readonly fetch: Fetch;
}

/** What an SDK call answered, or the HTTP status BuildBase refused it with. */
type Outcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly status: number; readonly error: unknown };

export function createBuildBaseBilling(options: BuildBaseBillingOptions): BuildBaseBilling {
  const client = buildBaseClient(options.server, options.fetch);

  /**
   * Runs an SDK call on the service credential's session. A 401 is
   * `buildbase.api_token_refused`; no answer is `dependency.unavailable`;
   * any other refusal is handed back for the caller to read.
   */
  async function call<T>(
    check: string,
    run: (bb: ReturnType<typeof client.withSession>) => Promise<T>,
  ): Promise<Outcome<T>> {
    const { sessionId } = await options.service();
    try {
      return { ok: true, value: await run(client.withSession(sessionId)) };
    } catch (error) {
      const status = statusOf(error);
      if (status === STATUS_UNAUTHORIZED) throw serviceCallRefused(check, status);
      if (status === undefined) throw unavailable(check, undefined, error);
      return { ok: false, status, error };
    }
  }

  /** A refusal nothing reads: `dependency.unavailable`. */
  const refused = (check: string, outcome: { status: number; error: unknown }) =>
    unavailable(check, outcome.status, outcome.error);

  /** A hold call whose 409 (already closed) or 404 (gone) needs nothing more. */
  const closed = (outcome: Outcome<unknown>) =>
    !outcome.ok && (outcome.status === STATUS_CONFLICT || outcome.status === STATUS_NOT_FOUND);

  return Object.freeze({
    async reserve(workspaceId, request) {
      const check = "credits_reserve";
      const outcome = await call(check, (bb) => bb.credits.reserve(workspaceId, request));
      if (outcome.ok) return parsed(check, outcome.value, holdAnswer);
      if (outcome.status === STATUS_PAYMENT_REQUIRED) {
        const available: unknown = Reflect.get(Object(outcome.error), "available");
        return { short: true, available: typeof available === "number" ? available : null };
      }
      throw refused(check, outcome);
    },
    async settle(workspaceId, hold, amount) {
      const check = "credits_settle";
      const settle = (at: number) =>
        call(check, (bb) => bb.credits.settle(workspaceId, hold.holdId, { amount: at }));
      const settled = await settle(amount);
      if (settled.ok || closed(settled)) return;
      // The work cost more than is left: take what the hold holds.
      if (settled.status === STATUS_PAYMENT_REQUIRED) {
        const capped = await settle(hold.amount);
        if (!capped.ok && !closed(capped)) throw refused(check, capped);
        return;
      }
      throw refused(check, settled);
    },
    async release(workspaceId, holdId) {
      const check = "credits_release";
      const released = await call(check, (bb) => bb.credits.release(workspaceId, holdId));
      if (!released.ok && !closed(released)) throw refused(check, released);
    },
    async entitlement(workspaceId) {
      const check = "entitlement";
      const outcome = await call(check, (bb) => bb.subscription.get(workspaceId));
      if (!outcome.ok) throw refused(check, outcome);
      const answer = parsed(check, outcome.value, entitlementAnswer);
      return answer.entitlement ?? { planSlug: null, features: {}, limits: {} };
    },
    async claim(workspaceId, slug, resourceId) {
      const check = "limit_claim";
      const outcome = await call(check, (bb) =>
        bb.workspaces.limits.claim(workspaceId, slug, { resourceId }),
      );
      if (outcome.ok) return true;
      if (outcome.status === STATUS_PAYMENT_REQUIRED) return false;
      throw refused(check, outcome);
    },
    async releaseClaim(workspaceId, slug, resourceId) {
      const check = "limit_release";
      const outcome = await call(check, (bb) =>
        bb.workspaces.limits.release(workspaceId, slug, { resourceId }),
      );
      if (!outcome.ok && outcome.status !== STATUS_NOT_FOUND) throw refused(check, outcome);
    },
  } satisfies BuildBaseBilling);
}
