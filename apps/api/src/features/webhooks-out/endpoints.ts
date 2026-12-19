/**
 * Adding, changing and removing webhook endpoints (F-048). Adding makes a
 * signing secret, keeps it in the workspace's vault and answers it once;
 * only its last 4 characters stay readable. Each change writes an audit
 * entry in the same batch. Removing an endpoint deletes its secret, its
 * delivery log and the retries still waiting.
 */
import { WEBHOOK_ENDPOINTS_MAX, SECRET_SHOWN_TAIL_CHARACTERS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  asc,
  auditLog,
  and,
  eq,
  inArray,
  webhookDeliveries,
  webhookEndpoints,
  webhookRetries,
  type Database,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import type { Change, WebhookContext } from "./context.ts";
import { isWebhookEventType, type WebhookEventType } from "./catalog.ts";
import { WEBHOOK_ERRORS } from "./errors.ts";
import { normalizeEndpointUrl, secretNameOf, subjectOf } from "./model.ts";
import { newSigningSecret } from "./signing.ts";

export type EndpointRow = Row<typeof webhookEndpoints>;

export interface EndpointInput {
  url: string;
  description?: string | undefined;
  events: readonly string[];
}

export interface EndpointChanges {
  url?: string | undefined;
  description?: string | undefined;
  events?: readonly string[] | undefined;
  enabled?: boolean | undefined;
}

export async function listEndpoints(db: Database, workspaceId: Id<"ws">): Promise<EndpointRow[]> {
  return await db.forWorkspace(workspaceId).select(webhookEndpoints, {
    orderBy: [asc(webhookEndpoints.createdAt), asc(webhookEndpoints.id)],
  });
}

export async function requireEndpoint(db: Database, workspaceId: Id<"ws">, id: string) {
  const [row] = await db
    .forWorkspace(workspaceId)
    .select(webhookEndpoints, { where: eq(webhookEndpoints.id, id) });
  if (row === undefined) throw new AppError(WEBHOOK_ERRORS.notFound, { details: { id } });
  return row;
}

function urlOf(input: string): string {
  const url = normalizeEndpointUrl(input);
  if (url === null) throw new AppError(WEBHOOK_ERRORS.invalidUrl, { details: { field: "url" } });
  return url;
}

function eventsOf(input: readonly string[]): WebhookEventType[] {
  const unknown = input.filter((type) => !isWebhookEventType(type));
  if (unknown.length > 0 || input.length === 0)
    throw new AppError(WEBHOOK_ERRORS.unknownEvent, { details: { events: unknown } });
  return [...new Set(input.filter(isWebhookEventType))].sort();
}

/** What the audit log keeps of an endpoint: never its secret. */
function snapshot(row: Pick<EndpointRow, "url" | "description" | "events" | "status">) {
  return { url: row.url, description: row.description, events: row.events, status: row.status };
}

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

export async function addEndpoint(
  context: WebhookContext,
  input: EndpointInput,
  change: Change,
): Promise<{ endpoint: EndpointRow; secret: string }> {
  const { db } = context.runtime;
  const url = urlOf(input.url);
  const events = eventsOf(input.events);
  if ((await listEndpoints(db, change.workspaceId)).length >= WEBHOOK_ENDPOINTS_MAX)
    throw new AppError(WEBHOOK_ERRORS.limitReached, { details: { max: WEBHOOK_ENDPOINTS_MAX } });
  const id: Id<"whk"> = context.runtime.newId("whk");
  const secret = newSigningSecret();
  const accountVault = context.vault.forWorkspace(change.workspaceId);
  await accountVault.put(secretNameOf(id), secret, change);
  const repository = db.forWorkspace(change.workspaceId);
  const row = {
    id,
    url,
    description: input.description?.trim() ?? "",
    events,
    status: "active" as const,
    secretLast4: secret.slice(secret.length - SECRET_SHOWN_TAIL_CHARACTERS),
    createdBy: change.actor,
  };
  try {
    const [inserted] = await db.batch([
      repository.insert(webhookEndpoints, row),
      audit(repository, change, "webhook.added", id, null, snapshot(row)),
    ]);
    const [endpoint] = inserted;
    if (endpoint === undefined) throw new AppError(WEBHOOK_ERRORS.notFound, { details: { id } });
    return { endpoint, secret };
  } catch (error) {
    await accountVault.delete(secretNameOf(id), change).catch(() => undefined);
    throw error;
  }
}

export async function updateEndpoint(
  context: WebhookContext,
  id: string,
  changes: EndpointChanges,
  change: Change,
): Promise<EndpointRow> {
  const { db } = context.runtime;
  const before = await requireEndpoint(db, change.workspaceId, id);
  // Turning it on or off by hand starts its health afresh (CR-139).
  const health = changes.enabled === undefined ? {} : { failingSince: null, disabledReason: null };
  const next = {
    url: changes.url === undefined ? before.url : urlOf(changes.url),
    description:
      changes.description === undefined ? before.description : changes.description.trim(),
    events: changes.events === undefined ? before.events : eventsOf(changes.events),
    status:
      changes.enabled === undefined
        ? before.status
        : changes.enabled
          ? ("active" as const)
          : ("disabled" as const),
  };
  const repository = db.forWorkspace(change.workspaceId);
  const [updated] = await db.batch([
    repository.update(webhookEndpoints, { ...next, ...health }, eq(webhookEndpoints.id, id)),
    audit(repository, change, "webhook.changed", id, snapshot(before), snapshot(next)),
  ]);
  const [row] = updated;
  if (row === undefined) throw new AppError(WEBHOOK_ERRORS.notFound, { details: { id } });
  return row;
}

export async function removeEndpoint(context: WebhookContext, id: string, change: Change) {
  const { db } = context.runtime;
  const before = await requireEndpoint(db, change.workspaceId, id);
  const repository = db.forWorkspace(change.workspaceId);
  const deliveries = repository.values(
    webhookDeliveries,
    webhookDeliveries.id,
    eq(webhookDeliveries.endpointId, id),
  );
  await db.batch([
    db
      .forInstance()
      .delete(
        webhookRetries,
        and(
          eq(webhookRetries.deliveryWorkspaceId, change.workspaceId),
          inArray(webhookRetries.deliveryId, deliveries),
        ),
      ),
    repository.delete(webhookDeliveries, eq(webhookDeliveries.endpointId, id)),
    repository.delete(webhookEndpoints, eq(webhookEndpoints.id, id)),
    audit(repository, change, "webhook.removed", id, snapshot(before), null),
  ]);
  await context.vault
    .forWorkspace(change.workspaceId)
    .delete(secretNameOf(id), change)
    .catch((error: unknown) => {
      context.logger.warn("webhook secret was not deleted", {
        code: error instanceof AppError ? error.code : "internal.unexpected",
      });
    });
}
