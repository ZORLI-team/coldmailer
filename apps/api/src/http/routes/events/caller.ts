/**
 * Who is calling, for the event explorer: the caller's workspace (every read
 * and replay is scoped to it, AC-F006-2) and their user id, recorded as the
 * actor of a replay. Sign-in and sessions arrive with T-014, which installs
 * the real resolver with `setCallerResolver` from `src/http/routes/index.ts`.
 * Until then nobody is signed in, so the resolver refuses every request, as
 * the permission guard already does.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Context } from "hono";
import type { AppEnv } from "../../types.ts";

export interface Caller {
  readonly workspaceId: Id<"ws">;
  readonly userId: string | null;
}

export type CallerResolver = (c: Context<AppEnv>) => Promise<Caller>;

export const refuseSignedOut: CallerResolver = () =>
  Promise.reject(new AppError(CORE_ERRORS.signedOut));

let resolver: CallerResolver = refuseSignedOut;

/** Replaces the caller resolver; answers the previous one. Used by tests and by T-014. */
export function setCallerResolver(next: CallerResolver): CallerResolver {
  const previous = resolver;
  resolver = next;
  return previous;
}

/** Callers already worked out, by request: guards and handlers ask more than once (CR-123, PERF-5). */
const callers = new WeakMap<Request, { resolver: CallerResolver; caller: Promise<Caller> }>();

export function callerOf(c: Context<AppEnv>): Promise<Caller> {
  const known = callers.get(c.req.raw);
  if (known?.resolver === resolver) return known.caller;
  const caller = resolver(c);
  callers.set(c.req.raw, { resolver, caller });
  return caller;
}

/** The member (or API key) acting, in the workspace the request names, as changes record them. */
export async function changeOf(c: Context<AppEnv>) {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return { actor: userId, workspaceId, correlationId: c.get("correlationId") };
}
