/**
 * Making, listing and revoking API keys (AC-F048-3). A key is made for one
 * workspace and one role, with the permission keys that role holds there
 * (within its maker's own); the key itself is answered once, and only its
 * secret's hash is kept. Revoking keeps the row, so the list shows who
 * revoked it and when. Each change writes an audit entry in its batch.
 */
import { API_KEYS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { and, apiKeys, asc, auditLog, eq, isNull, type Database, type Row } from "@ce/db";
import type { Change, WebhookContext } from "../webhooks-out/context.ts";
import { API_KEY_ERRORS } from "./errors.ts";
import type { RoleMaps } from "./roles.ts";
import { newKey } from "./token.ts";

export type ApiKeyRow = Row<typeof apiKeys>;

const subjectOf = (id: string) => `api_key:${id}`;

export async function listKeys(db: Database, workspaceId: Id<"ws">): Promise<ApiKeyRow[]> {
  return await db
    .forWorkspace(workspaceId)
    .select(apiKeys, { orderBy: [asc(apiKeys.createdAt), asc(apiKeys.id)] });
}

export function keyView(row: ApiKeyRow) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    permissions: row.permissions,
    prefix: row.prefix,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
  };
}

export async function createKey(
  context: Pick<WebhookContext, "runtime">,
  input: { name: string; role: string },
  roles: RoleMaps,
  change: Change,
): Promise<{ key: ApiKeyRow; token: string }> {
  const { db, newId } = context.runtime;
  const permissions = roles.grants(input.role);
  if (permissions === null)
    throw new AppError(API_KEY_ERRORS.unknownRole, {
      details: { role: input.role, roles: [...roles.roles] },
    });
  const live = (await listKeys(db, change.workspaceId)).filter((row) => row.revokedAt === null);
  if (live.length >= API_KEYS_MAX)
    throw new AppError(API_KEY_ERRORS.limitReached, { details: { max: API_KEYS_MAX } });
  const id: Id<"key"> = newId("key");
  const { token, secretHash, prefix } = await newKey(change.workspaceId, id);
  const repository = db.forWorkspace(change.workspaceId);
  const row = {
    id,
    name: input.name.trim(),
    role: input.role,
    permissions,
    secretHash,
    prefix,
    createdBy: change.actor,
    lastUsedAt: null,
    revokedAt: null,
    revokedBy: null,
  };
  const [inserted] = await db.batch([
    repository.insert(apiKeys, row),
    repository.insert(auditLog, {
      actor: change.actor,
      action: "api_key.created",
      subject: subjectOf(id),
      before: null,
      after: { name: row.name, role: row.role, permissions },
      correlationId: change.correlationId,
    }),
  ]);
  const [key] = inserted;
  if (key === undefined) throw new AppError(API_KEY_ERRORS.notFound, { details: { id } });
  return { key, token };
}

export async function revokeKey(
  context: Pick<WebhookContext, "runtime">,
  id: string,
  change: Change,
): Promise<ApiKeyRow> {
  const { db, now } = context.runtime;
  const repository = db.forWorkspace(change.workspaceId);
  const [found] = await repository.select(apiKeys, { where: eq(apiKeys.id, id) });
  if (found === undefined) throw new AppError(API_KEY_ERRORS.notFound, { details: { id } });
  if (found.revokedAt !== null) return found;
  const [updated] = await db.batch([
    repository.update(
      apiKeys,
      { revokedAt: now(), revokedBy: change.actor },
      and(eq(apiKeys.id, id), isNull(apiKeys.revokedAt)),
    ),
    repository.insert(auditLog, {
      actor: change.actor,
      action: "api_key.revoked",
      subject: subjectOf(id),
      before: { name: found.name, role: found.role },
      after: null,
      correlationId: change.correlationId,
    }),
  ]);
  return updated[0] ?? found;
}
