/**
 * The scheduled checks (AC-F045-3), a job of the every-minute Cron Trigger
 * (`src/cron/index.ts`): it checks the tracking domains whose check is due,
 * earliest first, at most TRACKING_DOMAIN_CHECKS_PER_SWEEP a run, each as
 * `system` with its own correlation id. A pending domain is due every
 * TRACKING_DOMAIN_PENDING_CHECK_MINUTES until active; an active or paused
 * one daily (TRACKING_DOMAIN_RECHECK_HOURS), so a broken CNAME or
 * certificate pauses tracking for new emails within a day. A domain which
 * is gone leaves the schedule; one still Pending after
 * TRACKING_DOMAIN_PENDING_EXPIRY_DAYS is removed (CR-139); one whose workspace is archived has its
 * Cloudflare custom hostname deleted first (CR-139), so no hostname is left
 * behind serving or held for nobody. A check
 * that cannot run (Cloudflare did not answer or refused, or the instance is
 * not set up) is logged by code and tried again at the domain's next due
 * time; the domain keeps its status. A removed domain's kept hostname
 * (T-085) is due once TRACKING_DOMAIN_REMOVED_KEEP_DAYS have passed, and is
 * then let go (`./removed/`).
 */
import {
  TRACKING_DOMAIN_CHECKS_PER_SWEEP,
  TRACKING_DOMAIN_PENDING_EXPIRY_DAYS,
} from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import { parseId, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { trackingHostnames, eq } from "@ce/db";
import type { WorkerEnv } from "../../config/env.ts";
import { loggerFor, type EventRuntime } from "../../events/runtime.ts";
import { isWorkspaceActive } from "../../platform/provisioning/directory.ts";
import { setupSecretsOf } from "../../platform/setup/index.ts";
import { createVault } from "../../platform/vault/index.ts";
import { removeTrackingDomain } from "./changes.ts";
import { runCheck } from "./check.ts";
import { saasClient } from "./cloudflare/setup.ts";
import type { TrackingContext } from "./context.ts";
import { trackingFetch } from "./network.ts";
import { isKept, letGo } from "./removed/index.ts";
import {
  dueChecks,
  findTrackingDomain,
  nextCheckAt,
  scheduleCheck,
  type HostnameRow,
} from "./store.ts";

export const SYSTEM_ACTOR = "system";

function forget(context: TrackingContext, due: HostnameRow) {
  const { db } = context.runtime;
  return db.forInstance().delete(trackingHostnames, eq(trackingHostnames.hostname, due.hostname));
}

/** An archived workspace's hostname: deleted at Cloudflare, then forgotten; kept for later when Cloudflare fails. */
async function releaseArchived(
  context: TrackingContext,
  due: HostnameRow,
  customHostnameId: string,
): Promise<void> {
  const { db } = context.runtime;
  try {
    const { client } = await saasClient(context);
    await client.deleteHostname(customHostnameId);
  } catch (error) {
    const { code, kind } = toAppError(error);
    context.logger.warn("archived tracking hostname kept for now", {
      domainId: due.domainId,
      code,
      kind,
    });
    const dueAt = nextCheckAt(context.runtime.now(), "active");
    await db.batch([scheduleCheck(db, due.hostname, dueAt, due.websiteUrl)]);
    return;
  }
  await db.batch([forget(context, due)]);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const PENDING_EXPIRY_MS = TRACKING_DOMAIN_PENDING_EXPIRY_DAYS * MS_PER_DAY;

/**
 * A domain still Pending after TRACKING_DOMAIN_PENDING_EXPIRY_DAYS is
 * removed, which frees its hostname (unique across the instance) for
 * whoever owns it (CR-139); a failed removal is tried at the next sweep.
 */
async function expire(context: TrackingContext, id: string, workspaceId: Id<"ws">) {
  const { runtime } = context;
  const correlationId = runtime.newId("cor");
  try {
    await removeTrackingDomain(context, id, { actor: SYSTEM_ACTOR, workspaceId, correlationId });
    context.logger.info("pending tracking domain expired", { domainId: id });
  } catch (error) {
    const { code, kind } = toAppError(error);
    context.logger.warn("pending tracking domain not expired yet", { domainId: id, code, kind });
  }
  return false;
}

async function checkOne(context: TrackingContext, due: HostnameRow): Promise<boolean> {
  const { runtime } = context;
  const { db } = runtime;
  if (isKept(due)) {
    await letGo(context, due);
    return false;
  }
  const workspaceId = parseId(due.domainWorkspaceId, "ws");
  const row = await findTrackingDomain(db, workspaceId, due.domainId);
  if (row !== null && !(await isWorkspaceActive(db, workspaceId))) {
    await releaseArchived(context, due, row.customHostnameId);
    return false;
  }
  if (row === null) {
    await db.batch([forget(context, due)]);
    return false;
  }
  if (row.activeSince === null && runtime.now() - row.createdAt >= PENDING_EXPIRY_MS)
    return expire(context, row.id, workspaceId);
  try {
    const { client } = await saasClient(context);
    const correlationId = runtime.newId("cor");
    const logger = loggerFor(runtime, correlationId, { domainId: row.id });
    await runCheck({ runtime, logger }, client, row, "scheduled", {
      actor: SYSTEM_ACTOR,
      workspaceId,
      correlationId,
    });
    return true;
  } catch (error) {
    const { code, kind } = toAppError(error);
    context.logger.error("tracking domain check failed", { domainId: row.id, code, kind });
    const dueAt = nextCheckAt(runtime.now(), row.status);
    await db.batch([scheduleCheck(db, row.hostname, dueAt, row.websiteUrl)]);
    return false;
  }
}

export async function checkDueTrackingDomains(context: TrackingContext): Promise<number> {
  const { runtime, logger } = context;
  const due = await dueChecks(runtime.db, runtime.now(), TRACKING_DOMAIN_CHECKS_PER_SWEEP);
  let checked = 0;
  for (const each of due) if (await checkOne(context, each)) checked += 1;
  if (checked > 0) logger.info("tracking domains checked", { checked });
  return checked;
}

async function workerEnv(): Promise<WorkerEnv> {
  const { env } = await import("cloudflare:workers");
  return env;
}

/** The cron job: the due domains, with the instance vault and this Worker's `fetch`. */
export async function checkTrackingDomains(runtime: EventRuntime, logger: Logger): Promise<number> {
  const { MASTER_KEY } = setupSecretsOf(await workerEnv());
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now });
  return checkDueTrackingDomains({ runtime, logger, vault, fetch: trackingFetch });
}
