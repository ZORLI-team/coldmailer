/**
 * Helpers for the ownership tests: the database on local D1, BuildBase-style
 * user ids, resources recorded in the ownership table, and
 * `member.role_changed` (version 2) envelopes. Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import { asc, auditLog, resourceScopes, type ResourceScope } from "@ce/db";
import { env } from "cloudflare:workers";
import { createEventRuntime } from "../../../events/runtime.ts";
import { claimResource } from "../store.ts";
import type { ResourceRef } from "../usage.ts";
import type { Viewer } from "../visibility.ts";

export const database = () => createEventRuntime(env).db;

/** A BuildBase user id: 24 hex characters. */
export function userId(): string {
  return [...crypto.getRandomValues(new Uint8Array(12))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

const PREFIXES = { mailbox: "mbx", persona: "prs", offer: "ofr", provider_app: "app" } as const;
export type TestType = keyof typeof PREFIXES;

/** Records a new resource of `type`, owned by `ownerId`, in `workspaceId` (null: the instance). */
export async function claim(
  workspaceId: Id<"ws"> | null,
  type: TestType,
  ownerId: string | null,
  scope: ResourceScope,
): Promise<ResourceRef> {
  const ref = { resourceType: type, resourceId: newId(PREFIXES[type]) };
  const db = database();
  await db.batch([claimResource(db, workspaceId, { ...ref, ownerId, scope })]);
  return ref;
}

export function viewer(
  workspaceId: Id<"ws">,
  user: string,
  admin = false,
  audited = false,
): Viewer {
  return { workspaceId, userId: user, isAdmin: admin, adminsReadPrivateContent: audited };
}

/** Every ownership row of a workspace, by id. */
export async function rowsOf(workspaceId: Id<"ws">) {
  return database()
    .forWorkspace(workspaceId)
    .select(resourceScopes, { orderBy: [asc(resourceScopes.resourceId)] });
}

/** The workspace's audit rows, oldest first. */
export async function auditOf(workspaceId: Id<"ws">) {
  return database()
    .forWorkspace(workspaceId)
    .select(auditLog, { orderBy: [asc(auditLog.seq)] });
}

/** A `member.role_changed` version 2 envelope. */
export function memberChanged(
  workspaceId: Id<"ws">,
  user: string,
  change: "joined" | "left" | "role_changed",
) {
  return {
    id: newId("evt"),
    type: "member.role_changed",
    version: 2,
    occurredAt: Date.UTC(2026, 10, 15),
    workspaceId,
    subject: `member:${user}`,
    actor: "buildbase",
    correlationId: newId("cor"),
    causationId: null,
    payload: {
      userId: user,
      change,
      role: change === "left" ? null : "editor",
      previousRole: change === "joined" ? null : "editor",
    },
  };
}
