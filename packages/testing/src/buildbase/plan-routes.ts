import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import type { FakeCore, FakeEnv } from "./core.ts";
import { ok, readBody, refuse } from "./core.ts";
import type { FakeLimitClaim, FakePlan } from "./state.ts";
import { isoAt } from "./state.ts";
import { reachable } from "./workspace-routes.ts";

const RESOURCE_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const claimBody = z.object({ resourceId: z.string().regex(RESOURCE_ID) });
/** `-1` is unlimited, as BuildBase's entitlement writes it. */
const UNLIMITED = -1;

/** A workspace with no plan: nothing on, no limits. */
const NO_PLAN: FakePlan = { planSlug: null, features: {}, limits: {} };

/**
 * Plans, under `/api/v1/public`: the workspace's subscription read with its
 * composed entitlement (features on or off, limit ceilings), and claims on a
 * limit (`limits.claim` and `limits.release` in `@buildbase/sdk` 1.2), with
 * the SDK's refusals (402 PLAN_LIMIT_REACHED at the ceiling, 404 for a
 * resource not held). A slug the plan does not name has no room, as a limit
 * the plan leaves out allows nothing (the fake's reading; CR-093).
 */
export function planRoutes(core: FakeCore): Hono<FakeEnv> {
  const app = new Hono<FakeEnv>();

  app.get("/workspaces/:id/subscription", (c) => {
    const found = reachable(core, c);
    if (found instanceof Response) return found;
    const plan = core.state.plans.get(found._id) ?? NO_PLAN;
    return ok(c, {
      subscription: plan.planSlug === null ? null : { _id: `sub-${found._id}`, status: "active" },
      entitlement: {
        subject: { type: "workspace", id: found._id },
        planSlug: plan.planSlug,
        standing: plan.planSlug === null ? "none" : "active",
        features: { ...found.features, ...plan.features },
        limits: plan.limits,
      },
    });
  });

  app.get("/workspaces/:id/limits/:slug", (c) => {
    const found = reachable(core, c);
    if (found instanceof Response) return found;
    const slug = c.req.param("slug");
    const limit = limitOf(core, found._id, slug);
    const claimed = activeClaims(core, found._id, slug).length;
    return ok(c, {
      slug,
      standing: "active",
      ...(limit === undefined ? {} : { limit: limit === UNLIMITED ? null : limit }),
      unlimited: limit === UNLIMITED,
      claimed,
      remaining: limit === undefined ? 0 : limit === UNLIMITED ? null : limit - claimed,
    });
  });

  app.post("/workspaces/:id/limits/:slug/claim", async (c) => {
    const found = reachable(core, c);
    if (found instanceof Response) return found;
    const body = await readBody(c, claimBody);
    if (!body) return refuse(c, 400, "Invalid claim");
    const slug = c.req.param("slug");
    const limit = limitOf(core, found._id, slug);
    const active = activeClaims(core, found._id, slug);
    const held = active.find((claim) => claim.resourceId === body.resourceId);
    if (held) return claimAnswer(c, slug, held, true, active.length, limit, 200);
    if (limit !== UNLIMITED && active.length >= (limit ?? 0))
      return refuse(c, 402, "Plan limit reached", {
        code: "PLAN_LIMIT_REACHED",
        slug,
        limit: limit ?? 0,
      });
    const claim: FakeLimitClaim = {
      id: core.newId(),
      workspaceId: found._id,
      slug,
      resourceId: body.resourceId,
      status: "active",
      claimedAt: isoAt(core.clock),
    };
    core.state.claims.push(claim);
    return claimAnswer(c, slug, claim, false, active.length + 1, limit, 201);
  });

  app.post("/workspaces/:id/limits/:slug/release", async (c) => {
    const found = reachable(core, c);
    if (found instanceof Response) return found;
    const body = await readBody(c, claimBody);
    if (!body) return refuse(c, 400, "Invalid release");
    const slug = c.req.param("slug");
    const claim = activeClaims(core, found._id, slug).find(
      (held) => held.resourceId === body.resourceId,
    );
    if (!claim) return refuse(c, 404, "Not held", { code: "CLAIM_NOT_FOUND" });
    claim.status = "released";
    claim.releasedAt = isoAt(core.clock);
    return ok(c, { slug, claim, claimed: activeClaims(core, found._id, slug).length });
  });

  return app;
}

function limitOf(core: FakeCore, workspaceId: string, slug: string): number | undefined {
  return (core.state.plans.get(workspaceId) ?? NO_PLAN).limits[slug];
}

function activeClaims(core: FakeCore, workspaceId: string, slug: string): FakeLimitClaim[] {
  return core.state.claims.filter(
    (claim) =>
      claim.workspaceId === workspaceId && claim.slug === slug && claim.status === "active",
  );
}

function claimAnswer(
  c: Context<FakeEnv>,
  slug: string,
  claim: FakeLimitClaim,
  existing: boolean,
  claimed: number,
  limit: number | undefined,
  status: 200 | 201,
): Response {
  return c.json(
    {
      success: true,
      data: {
        slug,
        claim,
        existing,
        claimed,
        limit: limit === UNLIMITED || limit === undefined ? null : limit,
        unlimited: limit === UNLIMITED,
      },
    },
    status,
  );
}
