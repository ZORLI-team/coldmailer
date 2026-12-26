/**
 * A removed tracking domain's kept hostname (T-085): keeping it at removal,
 * which paths it still serves, and letting it go once its emails aged out.
 */
import { TRACKING_DOMAIN_REMOVED_KEEP_DAYS } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import { MS_PER_DAY } from "@ce/core/time";
import { and, eq, isNotNull, trackingHostnames, type Database, type Row } from "@ce/db";
// Not the feature index: the suppression feature imports the tracking domains' index.
import { UNSUBSCRIBE_PATH } from "../../suppression/headers.ts";
import { saasClient } from "../cloudflare/setup.ts";
import type { TrackingContext } from "../context.ts";
import { nextCheckAt } from "../store.ts";

type HostnameRow = Row<typeof trackingHostnames>;

/** A hostname entry kept after its domain was removed. */
export type KeptHostname = HostnameRow & { removedAt: number; customHostnameId: string };

/** The paths a removed domain's hostname still serves: unsubscribe links only. */
export const REMOVED_HOST_PATHS: readonly string[] = Object.freeze([`${UNSUBSCRIBE_PATH}/`]);

export function servedAfterRemoval(pathname: string): boolean {
  return REMOVED_HOST_PATHS.some((prefix) => pathname.startsWith(prefix));
}

export function isKept(row: HostnameRow): row is KeptHostname {
  return row.removedAt !== null && row.customHostnameId !== null;
}

/** Marks the domain's hostname entry removed, kept until TRACKING_DOMAIN_REMOVED_KEEP_DAYS from `now`. */
export function keepRemovedHostname(
  db: Database,
  domain: { id: string; hostname: string; customHostnameId: string },
  now: number,
) {
  return db.forInstance().update(
    trackingHostnames,
    {
      removedAt: now,
      customHostnameId: domain.customHostnameId,
      dueAt: now + TRACKING_DOMAIN_REMOVED_KEEP_DAYS * MS_PER_DAY,
    },
    and(eq(trackingHostnames.hostname, domain.hostname), eq(trackingHostnames.domainId, domain.id)),
  );
}

/**
 * Lets a kept hostname go: deletes its custom hostname on Cloudflare, then
 * its entry. When Cloudflare cannot be reached (or the instance is no
 * longer set up) the entry stays and is tried again after
 * TRACKING_DOMAIN_RECHECK_HOURS, as a failed check is; answers whether it
 * was let go.
 */
export async function letGo(context: TrackingContext, kept: KeptHostname): Promise<boolean> {
  const { db } = context.runtime;
  try {
    const { client } = await saasClient(context);
    await client.deleteHostname(kept.customHostnameId);
  } catch (error) {
    const { code, kind } = toAppError(error);
    context.logger.warn("removed tracking hostname kept for now", {
      domainId: kept.domainId,
      code,
      kind,
    });
    const dueAt = nextCheckAt(context.runtime.now(), "active");
    await db.batch([
      db
        .forInstance()
        .update(trackingHostnames, { dueAt }, eq(trackingHostnames.hostname, kept.hostname)),
    ]);
    return false;
  }
  await db.batch([
    db
      .forInstance()
      .delete(
        trackingHostnames,
        and(eq(trackingHostnames.hostname, kept.hostname), isNotNull(trackingHostnames.removedAt)),
      ),
  ]);
  return true;
}
