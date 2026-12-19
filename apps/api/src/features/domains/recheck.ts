/**
 * The daily recheck (AC-F022-2), a job of the every-minute Cron Trigger
 * (`src/cron/index.ts`): it checks the domains whose next check is due,
 * earliest first, at most DOMAIN_CHECKS_PER_SWEEP a run, each as `system`
 * with its own correlation id. A domain whose workspace is archived, or
 * which is gone, leaves the schedule. A check that cannot run is logged by
 * code and tried again after DOMAIN_INCONCLUSIVE_RECHECK_MINUTES, so it
 * never holds back the others.
 */
import { DOMAIN_CHECKS_PER_SWEEP } from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import { parseId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { loggerFor, type EventRuntime } from "../../events/runtime.ts";
import { isWorkspaceActive } from "../../platform/provisioning/directory.ts";
import { dohResolver, type Fetcher } from "./dns/doh.ts";
import type { DnsResolver } from "./dns/resolver.ts";
import { domainsFetch } from "./network.ts";
import { runCheck } from "./run-check.ts";
import { domainSettings } from "./settings.ts";
import {
  dueRechecks,
  findDomain,
  nextCheckAt,
  scheduleRecheck,
  unscheduleRecheck,
  type RecheckRow,
} from "./store.ts";

export const SYSTEM_ACTOR = "system";

/** The resolver the instance's `dns_resolver` setting names, over `fetch`. */
export async function instanceResolver(
  runtime: EventRuntime,
  logger: Logger,
  fetch: Fetcher,
): Promise<DnsResolver> {
  return dohResolver({ url: await domainSettings(runtime, logger).resolverUrl(), fetch });
}

async function recheckOne(
  runtime: EventRuntime,
  resolver: DnsResolver,
  due: RecheckRow,
): Promise<"checked" | "dropped"> {
  const { db } = runtime;
  const workspaceId = parseId(due.domainWorkspaceId, "ws");
  const row = (await isWorkspaceActive(db, workspaceId))
    ? await findDomain(db, workspaceId, due.domainId)
    : null;
  if (row === null) {
    await db.batch([unscheduleRecheck(db, due.domainId)]);
    return "dropped";
  }
  const correlationId = runtime.newId("cor");
  const checkLogger = loggerFor(runtime, correlationId, { domainId: row.id });
  await runCheck({ runtime, logger: checkLogger, resolver }, row, "daily", {
    actor: SYSTEM_ACTOR,
    workspaceId,
    correlationId,
  });
  return "checked";
}

export async function recheckDueDomains(
  runtime: EventRuntime,
  logger: Logger,
  fetch: Fetcher,
): Promise<number> {
  const due = await dueRechecks(runtime.db, runtime.now(), DOMAIN_CHECKS_PER_SWEEP);
  if (due.length === 0) return 0;
  const resolver = await instanceResolver(runtime, logger, fetch);
  let checked = 0;
  for (const each of due) {
    try {
      if ((await recheckOne(runtime, resolver, each)) === "checked") checked += 1;
    } catch (error) {
      const { code, kind } = toAppError(error);
      logger.error("sending domain recheck failed", { domainId: each.domainId, code, kind });
      const { db } = runtime;
      const workspaceId = parseId(each.domainWorkspaceId, "ws");
      await db.batch([
        ...scheduleRecheck(
          db,
          { id: each.domainId, workspaceId },
          nextCheckAt(runtime.now(), true),
        ),
      ]);
    }
  }
  if (checked > 0) logger.info("sending domains rechecked", { checked });
  return checked;
}

/** The cron job: the due domains, over this Worker's `fetch` (`./network.ts`). */
export function recheckSendingDomains(runtime: EventRuntime, logger: Logger): Promise<number> {
  return recheckDueDomains(runtime, logger, domainsFetch);
}
