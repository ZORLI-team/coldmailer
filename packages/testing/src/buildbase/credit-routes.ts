import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { MS_PER_SECOND } from "../clock/index.ts";
import type { FakeCore, FakeEnv } from "./core.ts";
import { ok, readBody, refuse } from "./core.ts";
import type { FakeCreditAccount, FakeCreditHold } from "./state.ts";
import { reachable } from "./workspace-routes.ts";

const reserveBody = z.object({
  amount: z.number().int().min(1),
  ttlSeconds: z.number().int().positive().optional(),
  description: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

const settleBody = z.object({ amount: z.number().int().min(0) });

/**
 * Workspace credits, under `/api/v1/public`: balance, reserve, settle and
 * release, with the SDK's refusals (402 INSUFFICIENT_CREDITS, 404
 * HOLD_NOT_FOUND, 409 HOLD_NOT_OPEN). Holds left unsettled expire.
 */
export function creditRoutes(core: FakeCore): Hono<FakeEnv> {
  const app = new Hono<FakeEnv>();

  app.get("/workspaces/:id/credits", (c) => {
    const found = reachable(core, c);
    if (found instanceof Response) return found;
    expireHolds(core);
    return ok(c, { ...creditAccount(core, found._id) });
  });

  app.post("/workspaces/:id/credits/reserve", async (c) => {
    const found = reachable(core, c);
    if (found instanceof Response) return found;
    const body = await readBody(c, reserveBody);
    if (!body) return refuse(c, 400, "Invalid reserve");
    expireHolds(core);
    const account = creditAccount(core, found._id);
    const earlier = [...core.state.holds.values()].find(
      (hold) =>
        hold.workspaceId === found._id &&
        body.idempotencyKey !== undefined &&
        hold.idempotencyKey === body.idempotencyKey,
    );
    if (earlier) return ok(c, { ...reserveAnswer(earlier, account), replayed: true });
    if (account.available < body.amount) {
      return refuse(c, 402, "Insufficient credits", {
        code: "INSUFFICIENT_CREDITS",
        available: account.available,
        requested: body.amount,
      });
    }
    const seconds = body.ttlSeconds ?? core.config.holdDefaultSeconds;
    const hold: FakeCreditHold = {
      _id: core.newToken("hold"),
      workspaceId: found._id,
      amount: body.amount,
      status: "held",
      expiresAt: core.clock.now() + seconds * MS_PER_SECOND,
      createdAt: core.clock.now(),
      ...(body.idempotencyKey === undefined ? {} : { idempotencyKey: body.idempotencyKey }),
      ...(body.description === undefined ? {} : { description: body.description }),
    };
    core.state.holds.set(hold._id, hold);
    account.available -= hold.amount;
    account.held += hold.amount;
    return ok(c, reserveAnswer(hold, account));
  });

  app.post("/workspaces/:id/credits/holds/:holdId/settle", async (c) => {
    const found = openHold(core, c);
    if (found instanceof Response) return found;
    const { hold, account } = found;
    const body = await readBody(c, settleBody);
    if (!body) return refuse(c, 400, "Invalid settle");
    const extra = Math.max(0, body.amount - hold.amount);
    if (extra > account.available) {
      return refuse(c, 402, "Insufficient credits", {
        code: "INSUFFICIENT_CREDITS",
        available: account.available,
        requested: extra,
      });
    }
    const returned = Math.max(0, hold.amount - body.amount);
    account.held -= hold.amount;
    account.available += returned - extra;
    account.totalConsumed += body.amount;
    hold.status = body.amount === 0 ? "released" : "settled";
    hold.settledAmount = body.amount;
    return ok(c, {
      holdId: hold._id,
      reserved: hold.amount,
      settled: body.amount,
      returned,
      expired: 0,
      extra,
      balanceAfter: account.available,
    });
  });

  app.post("/workspaces/:id/credits/holds/:holdId/release", (c) => {
    const found = openHold(core, c);
    if (found instanceof Response) return found;
    const { hold, account } = found;
    account.held -= hold.amount;
    account.available += hold.amount;
    hold.status = "released";
    return ok(c, {
      holdId: hold._id,
      amount: hold.amount,
      status: hold.status,
      reason: "released",
      returned: hold.amount,
      expired: 0,
      balanceAfter: account.available,
    });
  });

  return app;
}

/** The workspace's credit account, opened with the starting balance on first use. */
export function creditAccount(core: FakeCore, workspaceId: string): FakeCreditAccount {
  let account = core.state.credits.get(workspaceId);
  if (!account) {
    const granted = core.config.startingCredits;
    account = {
      available: granted,
      held: 0,
      totalGranted: granted,
      totalConsumed: 0,
      totalExpired: 0,
      totalRefunded: 0,
    };
    core.state.credits.set(workspaceId, account);
  }
  return account;
}

/** Gives back every hold whose time ran out. */
function expireHolds(core: FakeCore): void {
  for (const hold of core.state.holds.values()) {
    if (hold.status !== "held" || hold.expiresAt > core.clock.now()) continue;
    const account = creditAccount(core, hold.workspaceId);
    account.held -= hold.amount;
    account.available += hold.amount;
    hold.status = "expired";
  }
}

function openHold(
  core: FakeCore,
  c: Context<FakeEnv>,
): { hold: FakeCreditHold; account: FakeCreditAccount } | Response {
  const found = reachable(core, c);
  if (found instanceof Response) return found;
  expireHolds(core);
  const hold = core.state.holds.get(c.req.param("holdId") ?? "");
  if (!hold || hold.workspaceId !== found._id) {
    return refuse(c, 404, "Hold not found", { code: "HOLD_NOT_FOUND" });
  }
  if (hold.status !== "held") {
    return refuse(c, 409, "Hold is not open", { code: "HOLD_NOT_OPEN", status: hold.status });
  }
  return { hold, account: creditAccount(core, found._id) };
}

function reserveAnswer(hold: FakeCreditHold, account: FakeCreditAccount) {
  return {
    holdId: hold._id,
    amount: hold.amount,
    status: hold.status,
    expiresAt: new Date(hold.expiresAt).toISOString(),
    available: account.available,
    held: account.held,
  };
}
