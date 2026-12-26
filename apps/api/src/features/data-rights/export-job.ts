/**
 * Asking for a workspace export and writing it (AC-F052-1, AC-F052-3). The
 * request commits the `data_exports` row (pending), its audit row and
 * `export.requested` in one batch; the export job, registered in
 * `src/events/handlers/index.ts`, streams one zip to R2 at a time, each
 * asking for the next with `export.continued` (CR-234), and marks the row
 * ready (or failed) with `export.completed` in the handler's batch. A
 * retried event finds the row already further and does nothing.
 */
import { createEvent, getEvent } from "@ce/core/events";
import { idSchema, type Id, type IdFactory, type IdPrefix } from "@ce/core/ids";
import { CORE_ERRORS, toAppError } from "@ce/core/errors";
import type { EventEnvelope } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import { EXPORTS_LISTED } from "@ce/core/constants";
import {
  and,
  auditLog,
  dataExports,
  desc,
  eq,
  type Database,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { z } from "zod";
import { workerBlobs, type BlobsSource } from "../../config/index.ts";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { privateContentFilter } from "./export-private.ts";
import type { ExportLimits } from "./export-rows.ts";
import { exportKey, writeExportZip, type WrittenZip } from "./export.ts";

export const EXPORT_HANDLER = "data_rights.write_export";

export interface ExportRequest {
  readonly workspaceId: Id<"ws">;
  readonly userId: string;
  readonly correlationId: string;
}

/** An id factory whose `evt_` id is `id`: the export's id is its event's id. */
function withEventId(id: Id<"evt">, fallback: IdFactory): IdFactory {
  return <Prefix extends IdPrefix>(prefix: Prefix): Id<Prefix> =>
    prefix === "evt" ? (id as string as Id<Prefix>) : fallback(prefix);
}

/** Records the export as pending, audited, and asks the job to write it; answers its id. */
export async function requestExport(
  runtime: EventRuntime,
  request: ExportRequest,
  logger: Logger,
): Promise<Id<"evt">> {
  const exportId = runtime.newId("evt");
  const event = createEvent(
    getEvent("export.requested", 1),
    {
      workspaceId: request.workspaceId,
      subject: `export:${exportId}`,
      actor: request.userId,
      correlationId: request.correlationId,
      payload: { exportId },
    },
    { newId: withEventId(exportId, runtime.newId), now: runtime.now },
  );
  const repository = runtime.db.forWorkspace(request.workspaceId);
  const uow = repository.unitOfWork();
  uow.add(
    repository.insert(dataExports, {
      id: exportId,
      status: "pending",
      requestedBy: request.userId,
      objectKey: null,
      tables: null,
      rows: null,
      bytes: null,
      failureCode: null,
      completedAt: null,
    }),
  );
  uow.add(
    repository.insert(auditLog, {
      actor: request.userId,
      action: "export.requested",
      subject: `export:${exportId}`,
      before: null,
      after: null,
      correlationId: request.correlationId,
    }),
  );
  await commitAndDispatch(runtime, uow, [event], logger);
  return exportId;
}

/** The export's row, or null when the workspace has none with this id. */
export async function exportOf(db: Database, workspaceId: Id<"ws">, exportId: string) {
  const [row] = await db
    .forWorkspace(workspaceId)
    .select(dataExports, { where: eq(dataExports.id, exportId) });
  return row ?? null;
}

/** The workspace's latest exports, newest first (EXPORTS_LISTED of them). */
export async function latestExports(db: Database, workspaceId: Id<"ws">) {
  return await db.forWorkspace(workspaceId).select(dataExports, {
    orderBy: [desc(dataExports.createdAt), desc(dataExports.id)],
    limit: EXPORTS_LISTED,
  });
}

const payload = z.object({ exportId: idSchema("evt"), files: z.number().int().default(0) });
const read = (event: EventEnvelope) =>
  parseWith(payload, event.payload, { source: `${event.type} payload` });

export interface ExportJobDeps extends BlobsSource {
  /** How much one zip holds; EXPORT_LIMITS unless a test says. */
  readonly limits?: ExportLimits;
}

/** The export while it is being written with `files` zips done; nothing else may move it on. */
const standsAt = (exportId: Id<"evt">, files: number) =>
  and(
    eq(dataExports.id, exportId),
    eq(dataExports.status, "pending"),
    eq(dataExports.files, files),
  );

async function standing(repository: ScopedRepository, exportId: Id<"evt">, files: number) {
  const [row] = await repository.select(dataExports, { where: standsAt(exportId, files) });
  return row;
}

function completed(
  context: HandlerContext,
  exportId: Id<"evt">,
  outcome: { tables: number; rows: number; bytes: number } | { failureCode: string },
) {
  const failureCode = "failureCode" in outcome ? outcome.failureCode : null;
  const written = "failureCode" in outcome ? { tables: 0, rows: 0, bytes: 0 } : outcome;
  context.emit(
    context.followUp("export.completed", {
      subject: `export:${exportId}`,
      payload: {
        exportId,
        status: failureCode === null ? "ready" : "failed",
        ...written,
        failureCode,
      },
    }),
  );
}

/** Marks the export failed; the zips it had written go with the others of their age. */
function fail(context: HandlerContext, exportId: Id<"evt">, files: number, failureCode: string) {
  context.add(
    context.repository.update(
      dataExports,
      { status: "failed", failureCode, progress: null, completedAt: context.now() },
      standsAt(exportId, files),
    ),
  );
  completed(context, exportId, { failureCode });
}

/** Records the zip just written, and asks for the next one unless it was the last. */
function moveOn(
  context: HandlerContext,
  { workspaceId, exportId }: { workspaceId: Id<"ws">; exportId: Id<"evt"> },
  row: Row<typeof dataExports>,
  zip: WrittenZip,
) {
  const files = row.files + 1;
  const bytes = (row.bytes ?? 0) + zip.bytes;
  const tables = zip.progress.tables.length;
  const rows = zip.progress.tables.reduce((total, table) => total + table.rows, 0);
  const at = standsAt(exportId, row.files);
  if (!zip.done) {
    const { progress } = zip;
    context.add(context.repository.update(dataExports, { files, bytes, progress }, at));
    context.emit(
      context.followUp("export.continued", {
        subject: `export:${exportId}`,
        payload: { exportId, files },
      }),
    );
    return;
  }
  context.add(
    context.repository.update(
      dataExports,
      {
        status: "ready",
        objectKey: exportKey(workspaceId, exportId),
        tables,
        rows,
        bytes,
        files,
        progress: null,
        completedAt: context.now(),
      },
      at,
    ),
  );
  completed(context, exportId, { tables, rows, bytes });
  context.logger.info("workspace export written", { tables, rows, bytes, files });
}

/** The export job: writes the next zip of a pending export. A busy R2 retries; anything else fails it. */
export function exportWriter(deps: ExportJobDeps = workerBlobs): EventHandler {
  return Object.freeze({
    name: EXPORT_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { workspaceId } = event;
      if (workspaceId === null) return;
      const { exportId, files } = read(event);
      const row = await standing(context.repository, exportId, files);
      if (row === undefined) return;
      try {
        const blobs = await deps.blobs();
        const written = await writeExportZip(
          context.repository,
          blobs,
          {
            workspaceId,
            exportId,
            now: context.now(),
            redact: await privateContentFilter(context.repository, row.requestedBy),
            zip: files + 1,
            progress: row.progress,
          },
          deps.limits,
        );
        // A person deleted meanwhile may be in it (`deleteExports`).
        if ((await standing(context.repository, exportId, files)) === undefined)
          await blobs.delete(written.key);
        else moveOn(context, { workspaceId, exportId }, row, written);
      } catch (error) {
        const failure = toAppError(error);
        if (failure.kind === "retryable") throw error;
        fail(context, exportId, files, failure.code);
        context.logger.warn("workspace export failed", { code: failure.code });
      }
    },
    /** Out of retries: it says it failed, instead of being written for ever. */
    onExhausted(event: EventEnvelope, context: HandlerContext) {
      const { exportId, files } = read(event);
      fail(context, exportId, files, CORE_ERRORS.unavailable.code);
      return Promise.resolve(true);
    },
  } satisfies EventHandler);
}
