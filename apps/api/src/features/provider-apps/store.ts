/**
 * The provider apps table's reads and writes, always through the scoped
 * repository: a workspace's apps with `forWorkspace`, the instance's
 * (workspace_id null) with `forInstance`.
 */
import { PROVIDER_APP_FAILURES_COUNTED_MAX, PROVIDER_APPS_MAX } from "@ce/core/constants";
import { parseId, type Id } from "@ce/core/ids";
import {
  and,
  asc,
  eq,
  gte,
  providerAppRefreshFailures,
  providerApps,
  type Database,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import type { Account } from "./model.ts";

export type ProviderAppRow = Row<typeof providerApps>;

/** The account a row belongs to: its workspace, or null for the instance. */
export function accountOfRow(row: Pick<ProviderAppRow, "workspaceId">): Account {
  return row.workspaceId === null ? null : parseId(row.workspaceId, "ws");
}

export function repositoryOf(db: Database, account: Account): ScopedRepository {
  return account === null ? db.forInstance() : db.forWorkspace(account);
}

/** The account's apps by name, at most PROVIDER_APPS_MAX. */
export async function listApps(db: Database, account: Account): Promise<ProviderAppRow[]> {
  return await repositoryOf(db, account).select(providerApps, {
    orderBy: [asc(providerApps.name), asc(providerApps.id)],
    limit: PROVIDER_APPS_MAX,
  });
}

/** The account's app with this id, or null. */
export async function findApp(
  db: Database,
  account: Account,
  id: Id<"app">,
): Promise<ProviderAppRow | null> {
  const [row] = await repositoryOf(db, account).select(providerApps, {
    where: eq(providerApps.id, id),
    limit: 1,
  });
  return row ?? null;
}

/** The app's refresh failures since `since`, counted up to PROVIDER_APP_FAILURES_COUNTED_MAX. */
export async function countRefreshFailures(
  db: Database,
  app: Pick<ProviderAppRow, "id" | "workspaceId">,
  since: number,
): Promise<number> {
  const rows = await repositoryOf(db, accountOfRow(app)).select(providerAppRefreshFailures, {
    where: and(
      eq(providerAppRefreshFailures.providerAppId, app.id),
      gte(providerAppRefreshFailures.failedAt, since),
    ),
    limit: PROVIDER_APP_FAILURES_COUNTED_MAX,
  });
  return rows.length;
}
