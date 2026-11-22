/**
 * The sending domains' reads and writes, always through the scoped
 * repository: a workspace's domains with `forWorkspace`, the recheck
 * schedule (instance-scoped) with `forInstance`.
 */
import { DOMAIN_RECHECK_HOURS, SENDING_DOMAINS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  asc,
  eq,
  lte,
  sendingDomainRechecks,
  sendingDomains,
  type Database,
  type Row,
} from "@ce/db";
import { DOMAIN_ERRORS } from "./errors.ts";

export type DomainRow = Row<typeof sendingDomains>;
export type RecheckRow = Row<typeof sendingDomainRechecks>;

const MS_PER_HOUR = 60 * 60 * 1000;

/** The workspace's domains by name, at most SENDING_DOMAINS_MAX. */
export async function listDomains(db: Database, workspaceId: Id<"ws">): Promise<DomainRow[]> {
  return await db.forWorkspace(workspaceId).select(sendingDomains, {
    orderBy: [asc(sendingDomains.domain)],
    limit: SENDING_DOMAINS_MAX,
  });
}

export async function findDomain(
  db: Database,
  workspaceId: Id<"ws">,
  id: string,
): Promise<DomainRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(sendingDomains, {
    where: eq(sendingDomains.id, id),
    limit: 1,
  });
  return row ?? null;
}

/** The workspace's domain with this name, or null. */
export async function findByName(
  db: Database,
  workspaceId: Id<"ws">,
  domain: string,
): Promise<DomainRow | null> {
  const [row] = await db.forWorkspace(workspaceId).select(sendingDomains, {
    where: eq(sendingDomains.domain, domain),
    limit: 1,
  });
  return row ?? null;
}

/** The domain, or 404 `domain.not_found`. */
export async function requireDomain(
  db: Database,
  workspaceId: Id<"ws">,
  id: string,
): Promise<DomainRow> {
  const row = await findDomain(db, workspaceId, id);
  if (row === null) throw new AppError(DOMAIN_ERRORS.notFound, { details: { domainId: id } });
  return row;
}

/** When a domain checked at `checkedAt` is due again: DOMAIN_RECHECK_HOURS later. */
export function nextCheckAt(checkedAt: number): number {
  return checkedAt + DOMAIN_RECHECK_HOURS * MS_PER_HOUR;
}

/** Replaces the domain's place in the recheck schedule (two queries for one batch). */
export function scheduleRecheck(
  db: Database,
  domain: { id: string; workspaceId: Id<"ws"> },
  dueAt: number,
) {
  const instance = db.forInstance();
  return [
    instance.delete(sendingDomainRechecks, eq(sendingDomainRechecks.domainId, domain.id)),
    instance.insert(sendingDomainRechecks, {
      domainId: domain.id,
      domainWorkspaceId: domain.workspaceId,
      dueAt,
    }),
  ] as const;
}

export function unscheduleRecheck(db: Database, id: string) {
  return db.forInstance().delete(sendingDomainRechecks, eq(sendingDomainRechecks.domainId, id));
}

/** The domains due for their recheck at `now`, earliest first, at most `limit`. */
export async function dueRechecks(db: Database, now: number, limit: number): Promise<RecheckRow[]> {
  return await db.forInstance().select(sendingDomainRechecks, {
    where: lte(sendingDomainRechecks.dueAt, now),
    orderBy: [asc(sendingDomainRechecks.dueAt)],
    limit,
  });
}
