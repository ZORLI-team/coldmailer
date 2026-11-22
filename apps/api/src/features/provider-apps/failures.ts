/**
 * What the mailbox coordinator (T-022) reports about a provider app
 * (docs/REFERENCE.md, Token lifecycle):
 *
 * - `recordRefreshFailure`: a refresh that failed with a 429, 5xx or
 *   timeout, counted in the app's health for PROVIDER_APP_FAILURE_WINDOW_HOURS
 *   (AC-F017-4). It is a query for the coordinator's own batch.
 * - `markProviderAppBroken`: the provider answered `invalid_client`, so the
 *   app is Broken: the mark, an audit entry and `provider_app.broken` commit
 *   together, exactly once until an admin saves new credentials (a
 *   `processed_events` mark keyed by the app's credentials version makes a second report
 *   of the same break a no-op, even when two arrive at once).
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  eq,
  isNull,
  processedEvents,
  providerAppRefreshFailures,
  providerApps,
  type Database,
  type ScopedQuery,
} from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { auditEntry } from "./context.ts";
import type { Account } from "./model.ts";
import { accountOfRow, findApp, repositoryOf, type ProviderAppRow } from "./store.ts";

export const PROVIDER_APP_BROKEN = "provider_app.broken";
export const BROKEN_MARK_HANDLER = "provider_apps.broken";

export function recordRefreshFailure(
  db: Database,
  app: Pick<ProviderAppRow, "id" | "workspaceId">,
  mailboxId: Id<"mbx">,
  failedAt: number,
): ScopedQuery<unknown> {
  return repositoryOf(db, accountOfRow(app)).insert(providerAppRefreshFailures, {
    providerAppId: app.id,
    mailboxId,
    failedAt,
  });
}

export interface BrokenReport {
  readonly providerAppId: Id<"app">;
  /** The app's workspace, or null for an instance app. */
  readonly account: Account;
  readonly actor: string;
  readonly correlationId: Id<"cor">;
  readonly causationId?: Id<"evt"> | null;
}

/** Marks the app Broken; answers false when it already was (nothing changes then). */
export async function markProviderAppBroken(
  runtime: EventRuntime,
  logger: Logger,
  report: BrokenReport,
): Promise<boolean> {
  const { db } = runtime;
  const { providerAppId: id, account } = report;
  const row = await findApp(db, account, id);
  if (row === null) throw new AppError(CORE_ERRORS.notFound, { details: { providerAppId: id } });
  if (row.brokenAt !== null) return false;
  const repository = repositoryOf(db, account);
  const uow = repository.unitOfWork();
  uow.add(
    repository.update(
      providerApps,
      { brokenAt: runtime.now() },
      and(eq(providerApps.id, id), isNull(providerApps.brokenAt)),
    ),
  );
  uow.add(
    repository.insert(processedEvents, {
      eventId: `${PROVIDER_APP_BROKEN}:${id}:${String(row.credentialsVersion)}`,
      handler: BROKEN_MARK_HANDLER,
    }),
  );
  uow.add(
    auditEntry(repository, report, PROVIDER_APP_BROKEN, id, { broken: false }, { broken: true }),
  );
  const event = createEvent(
    getEvent(PROVIDER_APP_BROKEN, 1),
    {
      workspaceId: account,
      correlationId: report.correlationId,
      causationId: report.causationId ?? null,
      subject: `provider_app:${id}`,
      actor: report.actor,
      payload: { providerAppId: id, provider: row.provider, reason: "invalid_client" },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  try {
    await commitAndDispatch(runtime, uow, [event], logger);
    return true;
  } catch (error) {
    if (error instanceof AppError && error.code === CORE_ERRORS.conflict.code) return false;
    throw error;
  }
}
