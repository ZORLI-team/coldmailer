/**
 * Hosted mode (F-050) over the facade's billing calls:
 *
 * - `charge` (AC-F050-1): in hosted mode, holds the work's estimate of
 *   credits in BuildBase before it starts (refused: 402
 *   `billing.insufficient_credits`, and the work does not start), runs it
 *   with its Browser Run metered, then settles the hold at
 *   what it used (released when it used nothing). A retry of the same work
 *   carries the same idempotency key, so it answers the same hold.
 * - `allows` (AC-F050-3): whether the workspace's plan turns a feature on,
 *   read from BuildBase and kept BILLING_PLAN_CACHE_SECONDS per isolate.
 * - `claim` and `release` (AC-F050-2): a mailbox or tracking domain held
 *   against the plan's limit; at the limit, 402 `billing.limit_reached`.
 *
 * In self-host mode (AC-F050-4) nothing reaches BuildBase: work runs
 * uncharged, every feature is on, and claims are not made (the instance's
 * own maximums apply).
 */
import { BILLING_HOLD_SECONDS, BILLING_PLAN_CACHE_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { MS_PER_SECOND } from "@ce/core/time";
import type { BrowserQuickActions } from "../../workflows/research/fetch/browser.ts";
import type { BuildBaseBilling, PlanEntitlement } from "../buildbase/index.ts";
import { BILLING_ERRORS } from "./errors.ts";
import { creditsOf, meteredBrowser, newMeter, type Meter } from "./meter.ts";
import type { BillingMode, PlanFeature, PlanLimit } from "./mode.ts";

/** One unit of work to charge. */
export interface Work {
  /** Names the unit of work, stable across its retries (`research:<run>:<step>`). */
  readonly key: string;
  /** The credits to hold before it starts. */
  readonly credits: number;
  /** What the hold is for, as BuildBase lists it. */
  readonly description: string;
}

/** What the work runs with: its meter, and the wrapper that fills it. */
export interface Charge {
  readonly meter: Meter;
  readonly browser: (browser: BrowserQuickActions) => BrowserQuickActions;
}

export interface Billing {
  mode(): Promise<BillingMode>;
  charge<T>(workspaceId: Id<"ws">, work: Work, run: (charge: Charge) => Promise<T>): Promise<T>;
  allows(workspaceId: Id<"ws">, feature: PlanFeature): Promise<boolean>;
  /** The same, for a workspace named by its BuildBase id (the MCP tools). */
  allowsBuildBase(buildBaseWorkspaceId: string, feature: PlanFeature): Promise<boolean>;
  claim(workspaceId: Id<"ws">, limit: PlanLimit, resourceId: string): Promise<void>;
  release(workspaceId: Id<"ws">, limit: PlanLimit, resourceId: string): Promise<void>;
}

export interface BillingDeps {
  readonly mode: () => Promise<BillingMode>;
  readonly buildBase: () => Promise<BuildBaseBilling>;
  /** Told when a hold could not be settled or released, after the work was done. */
  readonly notClosed: (error: unknown, work: { key: string; credits: number }) => void;
  /** The workspace's BuildBase id, or null when it is not provisioned. */
  readonly buildBaseIdOf: (workspaceId: Id<"ws">) => Promise<string | null>;
  readonly now: () => number;
}

const plans = new Map<string, { readonly at: number; readonly plan: PlanEntitlement }>();

/** Forgets every plan this isolate read (tests; a plan changed). */
export function forgetPlans(): void {
  plans.clear();
}

export function createBilling(deps: BillingDeps): Billing {
  const hosted = async () => (await deps.mode()) === "hosted";

  async function buildBaseId(workspaceId: Id<"ws">): Promise<string> {
    const id = await deps.buildBaseIdOf(workspaceId);
    if (id === null)
      throw new AppError(CORE_ERRORS.unavailable, {
        details: { service: "buildbase", check: "workspace_provisioned" },
      });
    return id;
  }

  async function planOf(buildBaseWorkspaceId: string): Promise<PlanEntitlement> {
    const cached = plans.get(buildBaseWorkspaceId);
    if (cached !== undefined && deps.now() - cached.at < BILLING_PLAN_CACHE_SECONDS * MS_PER_SECOND)
      return cached.plan;
    const plan = await (await deps.buildBase()).entitlement(buildBaseWorkspaceId);
    plans.set(buildBaseWorkspaceId, { at: deps.now(), plan });
    return plan;
  }

  const allowsBuildBase = async (buildBaseWorkspaceId: string, feature: PlanFeature) =>
    !(await hosted()) || (await planOf(buildBaseWorkspaceId)).features[feature] === true;

  async function charge<T>(
    workspaceId: Id<"ws">,
    work: Work,
    run: (charge: Charge) => Promise<T>,
  ): Promise<T> {
    const meter = newMeter();
    const charged: Charge = Object.freeze({
      meter,
      browser: (browser: BrowserQuickActions) => meteredBrowser(browser, meter, deps.now),
    });
    if (!(await hosted())) return await run(charged);
    const id = await buildBaseId(workspaceId);
    const buildBase = await deps.buildBase();
    const hold = await buildBase.reserve(id, {
      amount: work.credits,
      ttlSeconds: BILLING_HOLD_SECONDS,
      description: work.description,
      idempotencyKey: work.key,
    });
    if ("short" in hold)
      throw new AppError(BILLING_ERRORS.insufficientCredits, {
        details: { needed: work.credits, available: hold.available },
      });
    try {
      return await run(charged);
    } finally {
      const used = creditsOf(meter);
      try {
        if (used === 0) await buildBase.release(id, hold.holdId);
        else await buildBase.settle(id, hold, used);
      } catch (error) {
        // The work stands, or its own error does (CR-223); BuildBase lets the hold go by itself.
        deps.notClosed(error, { key: work.key, credits: used });
      }
    }
  }

  return Object.freeze({
    mode: deps.mode,
    charge,
    async allows(workspaceId, feature) {
      if (!(await hosted())) return true;
      return await allowsBuildBase(await buildBaseId(workspaceId), feature);
    },
    allowsBuildBase,
    async claim(workspaceId, limit, resourceId) {
      if (!(await hosted())) return;
      const claimed = await (
        await deps.buildBase()
      ).claim(await buildBaseId(workspaceId), limit, resourceId);
      if (!claimed) throw new AppError(BILLING_ERRORS.limitReached, { details: { limit } });
    },
    async release(workspaceId, limit, resourceId) {
      if (!(await hosted())) return;
      await (
        await deps.buildBase()
      ).releaseClaim(await buildBaseId(workspaceId), limit, resourceId);
    },
  } satisfies Billing);
}
