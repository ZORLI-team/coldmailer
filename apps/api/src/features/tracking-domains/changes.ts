/**
 * Adding, editing and removing a tracking domain (AC-F045-1). Adding
 * creates the custom hostname on the instance's Cloudflare for SaaS zone
 * first, then writes the workspace's row, the instance's hostname entry and
 * an audit entry in one batch, keeping Cloudflare's first answer (usually
 * Pending: the CNAME is not there yet). If the rows cannot be written, the
 * custom hostname is deleted again. Removing deletes the custom hostname
 * and the rows, except that a domain which was ever active keeps its
 * hostname and custom hostname for TRACKING_DOMAIN_REMOVED_KEEP_DAYS, so
 * unsubscribe links already sent through it keep working (T-085,
 * `./removed/`); the same workspace adding it again picks it back up.
 */
import { TRACKING_DOMAINS_MAX } from "@ce/core/constants";
import { AppError, isConflict, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { auditLog, eq, trackingDomains, trackingHostnames, type ScopedRepository } from "@ce/db";
import { PLAN_LIMITS, workerBilling } from "../../platform/billing/index.ts";
import { applyState } from "./check.ts";
import { saasClient } from "./cloudflare/setup.ts";
import type { Change, TrackingContext } from "./context.ts";
import { TRACKING_DOMAIN_ERRORS } from "./errors.ts";
import { isKept, keepRemovedHostname, type KeptHostname } from "./removed/index.ts";
import { defaultWebsite, normalizeHostname, normalizeWebsite, subjectOf } from "./model.ts";
import {
  findHostname,
  listTrackingDomains,
  removeHostname,
  requireTrackingDomain,
  scheduleCheck,
  type TrackingDomainRow,
} from "./store.ts";

function audit(
  repository: ScopedRepository,
  change: Change,
  action: string,
  id: string,
  before: object | null,
  after: object | null,
) {
  return repository.insert(auditLog, {
    actor: change.actor,
    action,
    subject: subjectOf(id),
    before,
    after,
    correlationId: change.correlationId,
  });
}

function websiteOf(input: string | null | undefined, hostname: string): string {
  const website =
    input == null || input.trim() === "" ? defaultWebsite(hostname) : normalizeWebsite(input);
  // A website at the tracking hostname itself would redirect to itself without end (CR-223).
  if (website === null || new URL(website).hostname === hostname)
    throw new AppError(TRACKING_DOMAIN_ERRORS.invalidWebsite, { details: { field: "websiteUrl" } });
  return website;
}

export async function addTrackingDomain(
  context: TrackingContext,
  input: { hostname: string; websiteUrl?: string | null | undefined },
  change: Change,
): Promise<TrackingDomainRow> {
  const { db } = context.runtime;
  const hostname = normalizeHostname(input.hostname);
  if (hostname === null)
    throw new AppError(TRACKING_DOMAIN_ERRORS.invalid, { details: { hostname: input.hostname } });
  const websiteUrl = websiteOf(input.websiteUrl, hostname);
  const { zone, client } = await saasClient(context);
  if (hostname === zone.zoneName || hostname.endsWith(`.${zone.zoneName}`))
    throw new AppError(TRACKING_DOMAIN_ERRORS.invalid, {
      details: { hostname, reason: "on this instance's own zone" },
    });
  if ((await listTrackingDomains(db, change.workspaceId)).length >= TRACKING_DOMAINS_MAX)
    throw new AppError(TRACKING_DOMAIN_ERRORS.limitReached, {
      details: { max: TRACKING_DOMAINS_MAX },
    });
  const found = await findHostname(db, hostname);
  // A hostname this workspace removed is picked back up; any other taken one is refused.
  const kept: KeptHostname | null =
    found !== null && isKept(found) && found.domainWorkspaceId === change.workspaceId
      ? found
      : null;
  if (found !== null && kept === null)
    throw new AppError(TRACKING_DOMAIN_ERRORS.alreadyAdded, { details: { hostname } });
  const id: Id<"dom"> = context.runtime.newId("dom");
  // Hosted mode: held against the plan's `tracking_domains` limit first (AC-F050-2).
  const billing = workerBilling();
  await billing.claim(change.workspaceId, PLAN_LIMITS.trackingDomains, id);
  const giveBack = () =>
    billing
      .release(change.workspaceId, PLAN_LIMITS.trackingDomains, id)
      .catch((cleanup: unknown) => {
        context.logger.warn("tracking domain claim left on the plan", {
          code: toAppError(cleanup).code,
        });
      });
  const created = await (async () => {
    const again = kept === null ? null : await client.hostname(kept.customHostnameId);
    return again ?? (await client.createHostname(hostname));
  })().catch(async (error: unknown) => {
    await giveBack();
    throw error;
  });
  const picksUp = kept !== null && created.id === kept.customHostnameId;
  const now = context.runtime.now();
  const repository = db.forWorkspace(change.workspaceId);
  const row = {
    id,
    hostname,
    websiteUrl,
    status: "pending" as const,
    customHostnameId: created.id,
    hostnameStatus: null,
    certificateStatus: null,
    problem: null,
    checkedAt: null,
    activeSince: null,
    pausedSince: null,
    addedBy: change.actor,
  };
  try {
    await db.batch([
      repository.insert(trackingDomains, row),
      ...(kept === null ? [] : [removeHostname(db, { id: kept.domainId, hostname })]),
      db.forInstance().insert(trackingHostnames, {
        hostname,
        domainId: id,
        domainWorkspaceId: change.workspaceId,
        websiteUrl,
        dueAt: now,
      }),
      audit(repository, change, "tracking_domain.added", id, null, { hostname, websiteUrl }),
    ]);
  } catch (error) {
    // A picked-up custom hostname stays: its entry, and the links it serves, are unchanged.
    if (!picksUp)
      await client.deleteHostname(created.id).catch((cleanup: unknown) => {
        const { code } = toAppError(cleanup);
        context.logger.warn("custom hostname left on Cloudflare", { domainId: id, code });
      });
    await giveBack();
    if (isConflict(error))
      throw new AppError(TRACKING_DOMAIN_ERRORS.alreadyAdded, {
        details: { hostname },
        cause: error,
      });
    throw error;
  }
  const stored = await requireTrackingDomain(db, change.workspaceId, id);
  return applyState(context, stored, created, "added", change);
}

/** Changes where the hostname's root path redirects. */
export async function setWebsite(
  context: TrackingContext,
  id: string,
  input: string | null,
  change: Change,
): Promise<TrackingDomainRow> {
  const { db } = context.runtime;
  const row = await requireTrackingDomain(db, change.workspaceId, id);
  const websiteUrl = websiteOf(input, row.hostname);
  const repository = db.forWorkspace(change.workspaceId);
  const [hostname] = await db.forInstance().select(trackingHostnames, {
    where: eq(trackingHostnames.hostname, row.hostname),
    limit: 1,
  });
  await db.batch([
    repository.update(trackingDomains, { websiteUrl }, eq(trackingDomains.id, row.id)),
    scheduleCheck(db, row.hostname, hostname?.dueAt ?? context.runtime.now(), websiteUrl),
    audit(
      repository,
      change,
      "tracking_domain.website_changed",
      row.id,
      { websiteUrl: row.websiteUrl },
      { websiteUrl },
    ),
  ]);
  return requireTrackingDomain(db, change.workspaceId, id);
}

/**
 * Removes the domain. One that was ever active sent emails through its
 * hostname, so the hostname and its custom hostname are kept for their
 * unsubscribe links (T-085); one that never was is forgotten at once.
 */
export async function removeTrackingDomain(
  context: TrackingContext,
  id: string,
  change: Change,
): Promise<void> {
  const { db } = context.runtime;
  const row = await requireTrackingDomain(db, change.workspaceId, id);
  const keep = row.activeSince !== null;
  if (!keep) {
    const { client } = await saasClient(context);
    await client.deleteHostname(row.customHostnameId);
  }
  const repository = db.forWorkspace(change.workspaceId);
  await db.batch([
    repository.delete(trackingDomains, eq(trackingDomains.id, row.id)),
    keep ? keepRemovedHostname(db, row, context.runtime.now()) : removeHostname(db, row),
    audit(
      repository,
      change,
      "tracking_domain.removed",
      row.id,
      { hostname: row.hostname },
      keep ? { keptForUnsubscribe: true } : null,
    ),
  ]);
  await workerBilling()
    .release(change.workspaceId, PLAN_LIMITS.trackingDomains, row.id)
    .catch((error: unknown) => {
      context.logger.warn("tracking domain claim left on the plan", {
        code: toAppError(error).code,
      });
    });
}
