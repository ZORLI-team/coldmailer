/**
 * The facade's billing calls (docs/ARCHITECTURE.md, Platform facade:
 * `credits.reserve/settle`; F-050): BuildBase's credit holds, a workspace's
 * plan (its composed entitlement) and claims on a plan's limits, on the
 * SDK 1.2's own routes under `/api/v1/public/workspaces/{id}`, called with
 * the service credential (AC-F011-3: the org API token as the Bearer):
 *
 * - `credits/reserve`, `credits/holds/{hold}/settle` and `.../release`
 *   (`credits.reserve`, `settle`, `release`; 402 INSUFFICIENT_CREDITS, 409
 *   HOLD_NOT_OPEN);
 * - `subscription` (`subscription.get`): its `entitlement`'s features and limits;
 * - `limits/{slug}/claim` and `.../release` (`workspaces.limits.claim`,
 *   `release`; 402 PLAN_LIMIT_REACHED).
 *
 * Whether BuildBase takes an org token on these routes is not confirmed
 * (CR-009); they are proved against the fake BuildBase. Every reserve
 * carries an idempotency key from the unit of work, so a retry answers the
 * same hold. A 401 is `buildbase.api_token_refused`; no answer, a 5xx or an
 * answer we cannot read is `dependency.unavailable`. Nothing is logged here.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { z } from "zod";
import type { Fetch } from "../../observability/index.ts";
import { serviceCallRefused, serviceHeaders, type ServiceSession } from "./service-session.ts";

const STATUS_UNAUTHORIZED = 401;
const STATUS_PAYMENT_REQUIRED = 402;
const STATUS_NOT_FOUND = 404;
const STATUS_CONFLICT = 409;

function enveloped<T>(schema: z.ZodType<T>): z.ZodType<T> {
  return z.union([z.object({ data: schema }).transform((answer): T => answer.data), schema]);
}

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
const refusalBody = z.object({ available: z.number().optional() }).catch({});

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
  readonly serverUrl: string;
  /** The service credential (the org API token), never a person's session. */
  readonly service: () => Promise<ServiceSession>;
  readonly fetch: Fetch;
}

function unavailable(check: string, status?: number, cause?: unknown): AppError {
  return new AppError(CORE_ERRORS.unavailable, {
    details: { service: "buildbase", check, ...(status === undefined ? {} : { status }) },
    ...(cause === undefined ? {} : { cause }),
  });
}

export function createBuildBaseBilling(options: BuildBaseBillingOptions): BuildBaseBilling {
  const base = options.serverUrl.replace(/\/+$/, "");
  const workspacePath = (workspaceId: string) =>
    `/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}`;

  async function call(check: string, path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = serviceHeaders(await options.service());
    if (body !== undefined) headers["content-type"] = "application/json";
    let response: Response;
    try {
      response = await options.fetch(`${base}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw unavailable(check, undefined, error);
    }
    if (response.status === STATUS_UNAUTHORIZED) throw serviceCallRefused(check, response.status);
    return response;
  }

  async function read<T>(check: string, response: Response, schema: z.ZodType<T>): Promise<T> {
    if (!response.ok) throw unavailable(check, response.status);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw unavailable(check, response.status);
    return parsed.data;
  }

  /** A hold call whose 409 (already closed) or 404 (gone) needs nothing more. */
  async function closeHold(check: string, path: string, body: unknown): Promise<Response | null> {
    const response = await call(check, path, body);
    if (response.status === STATUS_CONFLICT || response.status === STATUS_NOT_FOUND) return null;
    return response;
  }

  return Object.freeze({
    async reserve(workspaceId, request) {
      const check = "credits_reserve";
      const response = await call(check, `${workspacePath(workspaceId)}/credits/reserve`, request);
      if (response.status === STATUS_PAYMENT_REQUIRED) {
        const body = refusalBody.parse(await response.json().catch(() => ({})));
        return { short: true, available: body.available ?? null };
      }
      return await read(check, response, holdAnswer);
    },
    async settle(workspaceId, hold, amount) {
      const check = "credits_settle";
      const path = `${workspacePath(workspaceId)}/credits/holds/${encodeURIComponent(hold.holdId)}/settle`;
      const settled = await closeHold(check, path, { amount });
      if (settled === null) return;
      // The work cost more than is left: take what the hold holds.
      if (settled.status === STATUS_PAYMENT_REQUIRED) {
        const capped = await closeHold(check, path, { amount: hold.amount });
        if (capped !== null && !capped.ok) throw unavailable(check, capped.status);
        return;
      }
      if (!settled.ok) throw unavailable(check, settled.status);
    },
    async release(workspaceId, holdId) {
      const check = "credits_release";
      const path = `${workspacePath(workspaceId)}/credits/holds/${encodeURIComponent(holdId)}/release`;
      const released = await closeHold(check, path, {});
      if (released !== null && !released.ok) throw unavailable(check, released.status);
    },
    async entitlement(workspaceId) {
      const check = "entitlement";
      const answer = await read(
        check,
        await call(check, `${workspacePath(workspaceId)}/subscription`),
        entitlementAnswer,
      );
      return answer.entitlement ?? { planSlug: null, features: {}, limits: {} };
    },
    async claim(workspaceId, slug, resourceId) {
      const check = "limit_claim";
      const path = `${workspacePath(workspaceId)}/limits/${encodeURIComponent(slug)}/claim`;
      const response = await call(check, path, { resourceId });
      if (response.status === STATUS_PAYMENT_REQUIRED) return false;
      if (!response.ok) throw unavailable(check, response.status);
      return true;
    },
    async releaseClaim(workspaceId, slug, resourceId) {
      const check = "limit_release";
      const path = `${workspacePath(workspaceId)}/limits/${encodeURIComponent(slug)}/release`;
      const response = await call(check, path, { resourceId });
      if (response.status === STATUS_NOT_FOUND) return;
      if (!response.ok) throw unavailable(check, response.status);
    },
  } satisfies BuildBaseBilling);
}
