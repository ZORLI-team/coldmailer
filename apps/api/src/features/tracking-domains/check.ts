/**
 * Checks a tracking domain against Cloudflare and keeps the result
 * (AC-F045-1, AC-F045-3): the custom hostname's status and its certificate's
 * decide Pending, Active or Paused. A domain that was active and breaks (the
 * CNAME moved or is gone, the certificate failed) is Paused, so new emails
 * stop using it (`trackingHostFor`) until a check finds it active again.
 * The row, its next check and, when the status changes, an audit entry are
 * written in one batch.
 */
import { auditLog, eq, trackingDomains, type ScopedQuery } from "@ce/db";
import type { CloudflareSaas } from "./cloudflare/client.ts";
import type { Change, TrackingContext } from "./context.ts";
import {
  problemOf,
  statusAfter,
  subjectOf,
  type CheckTrigger,
  type HostnameState,
} from "./model.ts";
import {
  nextCheckAt,
  requireTrackingDomain,
  scheduleCheck,
  type TrackingDomainRow,
} from "./store.ts";

export type CheckContext = Pick<TrackingContext, "runtime" | "logger">;

/** Keeps what Cloudflare said of the domain's hostname (null: it is gone). */
export async function applyState(
  context: CheckContext,
  row: TrackingDomainRow,
  state: HostnameState | null,
  trigger: CheckTrigger,
  change: Change,
): Promise<TrackingDomainRow> {
  const { runtime, logger } = context;
  const { db } = runtime;
  const now = runtime.now();
  const problem = problemOf(state);
  const status = statusAfter(row.status, problem);
  const activeSince = status === "active" && row.status !== "active" ? now : row.activeSince;
  const pausedSince =
    status === "paused" ? (row.status === "paused" ? row.pausedSince : now) : null;
  const repository = db.forWorkspace(change.workspaceId);
  const queries: ScopedQuery<unknown>[] = [
    repository.update(
      trackingDomains,
      {
        status,
        hostnameStatus: state?.status ?? null,
        certificateStatus: state?.certificateStatus ?? null,
        problem,
        checkedAt: now,
        activeSince,
        pausedSince,
      },
      eq(trackingDomains.id, row.id),
    ),
    scheduleCheck(db, row.hostname, nextCheckAt(now, status), row.websiteUrl),
  ];
  if (status !== row.status)
    queries.push(
      repository.insert(auditLog, {
        actor: change.actor,
        action: `tracking_domain.${status}`,
        subject: subjectOf(row.id),
        before: { status: row.status },
        after: { status, problem, trigger },
        correlationId: change.correlationId,
      }),
    );
  await db.batch(queries);
  const fields = { domainId: row.id, status, problem, trigger };
  if (status === "paused" && row.status !== "paused")
    logger.warn("tracking domain paused: new emails are not tracked through it", fields);
  else logger.info("tracking domain checked", fields);
  return requireTrackingDomain(db, change.workspaceId, row.id);
}

/** Asks Cloudflare for the hostname, then keeps the result; a failed call throws and changes nothing. */
export async function runCheck(
  context: CheckContext,
  client: CloudflareSaas,
  row: TrackingDomainRow,
  trigger: CheckTrigger,
  change: Change,
): Promise<TrackingDomainRow> {
  const state = await client.hostname(row.customHostnameId);
  return applyState(context, row, state, trigger, change);
}
