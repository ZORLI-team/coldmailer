/**
 * What uses a shared resource (AC-F013-2): un-sharing is refused while a
 * campaign uses it. The features that use resources (campaigns, T-053) add a
 * check with `resourceUsage.define(...)`; each answers the ids of what uses
 * the resource in the workspace, or none.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { OWNERSHIP_ERRORS } from "./errors.ts";

export interface ResourceRef {
  readonly resourceType: string;
  readonly resourceId: string;
}

export interface UsageCheck {
  /** Stable name, such as `campaigns`. */
  readonly name: string;
  usersOf(db: Database, workspaceId: Id<"ws">, resource: ResourceRef): Promise<readonly string[]>;
}

export interface UsageChecks {
  /** Adds a check; answers a function that removes it again. */
  define(check: UsageCheck): () => void;
  /** Every user of the resource, by check name; empty when nothing uses it. */
  usersOf(
    db: Database,
    workspaceId: Id<"ws">,
    resource: ResourceRef,
  ): Promise<Record<string, readonly string[]>>;
}

export function createUsageChecks(): UsageChecks {
  const checks = new Map<string, UsageCheck>();
  return Object.freeze({
    define(check: UsageCheck) {
      checks.set(check.name, check);
      return () => {
        if (checks.get(check.name) === check) checks.delete(check.name);
      };
    },
    async usersOf(db: Database, workspaceId: Id<"ws">, resource: ResourceRef) {
      const found: Record<string, readonly string[]> = {};
      for (const check of checks.values()) {
        const users = await check.usersOf(db, workspaceId, resource);
        if (users.length > 0) found[check.name] = users;
      }
      return found;
    },
  });
}

/** The checks un-sharing runs. Features that use resources add theirs. */
export const resourceUsage = createUsageChecks();

/** Refuses with 409 `ownership.in_use` while anything uses the resource. */
export async function assertUnused(
  checks: UsageChecks,
  db: Database,
  workspaceId: Id<"ws">,
  resource: ResourceRef,
): Promise<void> {
  const usedBy = await checks.usersOf(db, workspaceId, resource);
  const users = Object.entries(usedBy).flatMap(([name, ids]) => ids.map((id) => `${name}:${id}`));
  if (users.length > 0)
    throw new AppError(OWNERSHIP_ERRORS.inUse, { details: { ...resource, usedBy: users } });
}
