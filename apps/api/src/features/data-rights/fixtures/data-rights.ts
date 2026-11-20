/**
 * The data rights Workers test harness, on the persona agent's (the
 * mailboxes harness's guards, caller and provisioned workspaces; the fake
 * model server; the agents on their Durable Objects): a scan of every table
 * for rows that mention a person, the outbox events of a workspace as the
 * queue would carry them, the export job and archive handler run as the
 * queue would, and a zip reader. Fake values only.
 */
import { parseEvent, type EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { and, asc, auditLog, eq, outboxEvents, workspaceTables } from "@ce/db";
import { env } from "cloudflare:workers";
import { runHandler } from "../../../events/run-handler.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { clock, db } from "../../mailboxes/fixtures/mailboxes-api.ts";
import { conversationForgetter } from "../conversations.ts";
import { exportWriter } from "../export-job.ts";
import type { MultipartLimits } from "../stream/multipart.ts";

export {
  BLANK,
  checked,
  created,
  member,
  NO_CHANGES,
  provisionedWorkspace,
  send,
  server,
  tell,
  useAgent,
  type As,
} from "../../../agents/persona-builder/fixtures/agent.ts";

export const quiet = createLogger({ correlationId: newId("cor"), sink: () => undefined });

/** The event log: ids and hashes, never content (CL-EVENT-02). */
export const EVENT_LOG = Object.freeze(["outbox_events", "processed_events", "dead_letters"]);

/**
 * Every row of the workspace (and every instance-wide row) that mentions
 * any of `terms`; the event log only with `eventLog: true`.
 */
export async function mentions(
  workspaceId: Id<"ws">,
  terms: readonly string[],
  options: { eventLog?: boolean } = {},
) {
  const found: string[] = [];
  const scopes = [db().forWorkspace(workspaceId), db().forInstance()];
  const tables = workspaceTables().filter(
    ({ name }) => options.eventLog === true || !EVENT_LOG.includes(name),
  );
  for (const { name, table } of tables)
    for (const scope of scopes)
      for (const row of await scope.select(table)) {
        const text = JSON.stringify(row).toLowerCase();
        const hit = terms.find((term) => text.includes(term.toLowerCase()));
        if (hit !== undefined) found.push(`${name}: ${hit}`);
      }
  return found;
}

/** The workspace's outbox events of `type`, as the queue carries them. */
export async function eventsOf(workspaceId: Id<"ws">, type: string): Promise<EventEnvelope[]> {
  const rows = await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, {
      where: eq(outboxEvents.type, type),
      orderBy: [asc(outboxEvents.createdAt)],
    });
  return rows.map((row) =>
    parseEvent({
      id: row.id,
      type: row.type,
      version: row.version,
      occurredAt: row.occurredAt,
      workspaceId: row.workspaceId,
      subject: row.subject,
      actor: row.actor,
      correlationId: row.correlationId,
      causationId: row.causationId,
      payload: row.payload,
    }),
  );
}

/** The workspace's audit rows of `action`. */
export async function auditOf(workspaceId: Id<"ws">, action: string) {
  return await db()
    .forWorkspace(workspaceId)
    .select(auditLog, { where: and(eq(auditLog.action, action)), orderBy: [asc(auditLog.seq)] });
}

function runtime() {
  return createEventRuntime(env, { now: () => clock.now() });
}

/**
 * Runs the export job on `event`, as the queue would; `blobs` stands in for
 * R2 and `limits` for the export's part size and size limit.
 */
export async function exported(
  event: EventEnvelope,
  blobs: R2Bucket = env.BLOBS,
  attempts = 1,
  limits?: MultipartLimits,
) {
  return await runHandler(
    runtime(),
    event,
    exportWriter({ blobs: () => Promise.resolve(blobs), limits }),
    attempts,
    quiet,
  );
}

/** Runs the persona conversations handler on `workspace.archived`, as the queue would. */
export async function archived(event: EventEnvelope) {
  return await runHandler(
    runtime(),
    event,
    conversationForgetter({ namespace: () => Promise.resolve(env.PERSONA_BUILDER) }),
    1,
    quiet,
  );
}

/** The files of a zip, by name (stored or deflated entries, as `zip.ts` and `stream/zip-stream.ts` write). */
export async function unzip(bytes: Uint8Array): Promise<Map<string, string>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files = new Map<string, string>();
  const decoder = new TextDecoder();
  for (let index = 0; index < count; index += 1) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const offset = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const localName = view.getUint16(offset + 26, true);
    const localExtra = view.getUint16(offset + 28, true);
    const start = offset + 30 + localName + localExtra;
    const data = bytes.subarray(start, start + size);
    const plain =
      method === 0
        ? data
        : new Uint8Array(
            await new Response(
              new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")),
            ).arrayBuffer(),
          );
    files.set(name, decoder.decode(plain));
    at += 46 + nameLength + extra + comment;
  }
  return files;
}
