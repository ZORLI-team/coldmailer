/**
 * The tracking domains' reads and writes, always through the scoped
 * repository: a workspace's domains with `forWorkspace`, the instance's
 * hostname map and check schedule with `forInstance`.
 */
import {
  TRACKING_DOMAIN_PENDING_CHECK_MINUTES,
  TRACKING_DOMAIN_RECHECK_HOURS,
  TRACKING_DOMAINS_MAX,
} from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { MINUTES_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  asc,
  eq,
  isNull,
  lte,
  trackingDomains,
  trackingHostnames,
  type Database,
  type Row,
} from "@ce/db";
import { TRACKING_DOMAIN_ERRORS } from "./errors.ts";
import type { TrackingDomainStatus } from "./model.ts";

export type TrackingDomainRow = Row<typeof trackingDomains>;
export type HostnameRow = Row<typeof trackingHostnames>;

/** The workspace's tracking domains by hostname, at most TRACKING_DOMAINS_MAX. */
export async function listTrackingDomains(
  db: Database,
  workspaceId: Id<"ws">,
): Promise<TrackingDomainRow[]> {
  return await db.forWorkspace(workspaceId).select(trackingDomains, {
    orderBy: [asc(trackingDomains.hostname)],
    limit: TRACKING_DOMAINS_MAX,
  });
}

export async function findTrackingDomain(
  db: Database,
  workspaceId: Id<"ws">,
  id: string,
): Promise<TrackingDomainRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(trackingDomains, {
    where: eq(trackingDomains.id, id),
    limit: 1,
  });
  return row ?? null;
}

/** The domain, or 404 `tracking_domain.not_found`. */
export async function requireTrackingDomain(
  db: Database,
  workspaceId: Id<"ws">,
  id: string,
): Promise<TrackingDomainRow> {
  const row = await findTrackingDomain(db, workspaceId, id);
  if (row === null)
    throw new AppError(TRACKING_DOMAIN_ERRORS.notFound, { details: { domainId: id } });
  return row;
}

/** The instance's entry for a hostname, from any workspace, or null. */
export async function findHostname(db: Database, hostname: string): Promise<HostnameRow | null> {
  const [row] = await db.forInstance().select(trackingHostnames, {
    where: eq(trackingHostnames.hostname, hostname),
    limit: 1,
  });
  return row ?? null;
}

/** The workspace's first active tracking hostname, by name, or null. */
export async function activeHostname(db: Database, workspaceId: Id<"ws">): Promise<string | null> {
  const [row] = await db.forWorkspace(workspaceId).select(trackingDomains, {
    where: eq(trackingDomains.status, "active"),
    orderBy: [asc(trackingDomains.hostname)],
    limit: 1,
  });
  return row?.hostname ?? null;
}

/** When a domain with this status is checked next: soon while pending, else daily. */
export function nextCheckAt(now: number, status: TrackingDomainStatus): number {
  const minutes =
    status === "pending"
      ? TRACKING_DOMAIN_PENDING_CHECK_MINUTES
      : TRACKING_DOMAIN_RECHECK_HOURS * MINUTES_PER_HOUR;
  return now + minutes * MS_PER_MINUTE;
}

/** Moves the domain's hostname to its next check, keeping where its root redirects. */
export function scheduleCheck(db: Database, hostname: string, dueAt: number, websiteUrl: string) {
  return db.forInstance().update(
    trackingHostnames,
    { dueAt, websiteUrl },
    // One removed while its check ran keeps its own day (CR-223).
    and(eq(trackingHostnames.hostname, hostname), isNull(trackingHostnames.removedAt)),
  );
}

export function removeHostname(db: Database, domain: { id: string; hostname: string }) {
  return db
    .forInstance()
    .delete(
      trackingHostnames,
      and(
        eq(trackingHostnames.hostname, domain.hostname),
        eq(trackingHostnames.domainId, domain.id),
      ),
    );
}

/** The hostnames due for their check at `now`, earliest first, at most `limit`. */
export async function dueChecks(db: Database, now: number, limit: number): Promise<HostnameRow[]> {
  return await db.forInstance().select(trackingHostnames, {
    where: lte(trackingHostnames.dueAt, now),
    orderBy: [asc(trackingHostnames.dueAt)],
    limit,
  });
}
