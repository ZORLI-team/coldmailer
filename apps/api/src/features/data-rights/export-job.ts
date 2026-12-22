/**
 * Asking for a workspace export and writing it (AC-F052-1, AC-F052-3). The
 * request commits the `data_exports` row (pending), its audit row and
 * `export.requested` in one batch; the export job, registered in
 * `src/events/handlers/index.ts`, streams the zip to R2 and marks the row
 * ready (or failed) with `export.completed` in the handler's batch. A
 * retried event finds the row already ready and does nothing.
 */
import { createEvent, getEvent } from "@ce/core/events";
import { idSchema, type Id, type IdFactory, type IdPrefix } from "@ce/core/ids";
import { toAppError } from "@ce/core/errors";
import type { EventEnvelope } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import { EXPORTS_LISTED } from "@ce/core/constants";
import { auditLog, dataExports, desc, eq, type Database } from "@ce/db";
import { z } from "zod";
import { workerEnv } from "../../config/index.ts";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { privateContentFilter } from "./export-private.ts";
import { writeExport, type WrittenExport } from "./export.ts";
import type { MultipartLimits } from "./stream/multipart.ts";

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

const requested = z.object({ exportId: idSchema("evt") });

export interface ExportJobDeps {
  readonly blobs: () => Promise<R2Bucket>;
  /** The part size and size limit; EXPORT_PART_BYTES and EXPORT_MAX_BYTES unless a test says. */
  readonly limits?: MultipartLimits;
}

const workerBlobs: ExportJobDeps = {
  blobs: async () => (await workerEnv()).BLOBS,
};

function finish(
  context: HandlerContext,
  exportId: Id<"evt">,
  outcome: { status: "ready"; written: WrittenExport } | { status: "failed"; code: string },
) {
  const ready = outcome.status === "ready" ? outcome.written : null;
  context.add(
    context.repository.update(
      dataExports,
      {
        status: outcome.status,
        objectKey: ready?.key ?? null,
        tables: ready?.tables ?? null,
        rows: ready?.rows ?? null,
        bytes: ready?.bytes ?? null,
        failureCode: outcome.status === "failed" ? outcome.code : null,
        completedAt: context.now(),
      },
      eq(dataExports.id, exportId),
    ),
  );
  context.emit(
    context.followUp("export.completed", {
      subject: `export:${exportId}`,
      payload: {
        exportId,
        status: outcome.status,
        tables: ready?.tables ?? 0,
        rows: ready?.rows ?? 0,
        bytes: ready?.bytes ?? 0,
        failureCode: outcome.status === "failed" ? outcome.code : null,
      },
    }),
  );
}

/** The export job: writes the zip of a pending export. A busy R2 retries; anything else fails it. */
export function exportWriter(deps: ExportJobDeps = workerBlobs): EventHandler {
  return Object.freeze({
    name: EXPORT_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      if (event.workspaceId === null) return;
      const { exportId } = parseWith(requested, event.payload, {
        source: "export.requested payload",
      });
      const [row] = await context.repository.select(dataExports, {
        where: eq(dataExports.id, exportId),
      });
      if (row === undefined || row.status !== "pending") return;
      try {
        const written = await writeExport(
          context.repository,
          await deps.blobs(),
          {
            workspaceId: event.workspaceId,
            exportId,
            now: context.now(),
            redact: await privateContentFilter(context.repository, row.requestedBy),
          },
          deps.limits,
        );
        finish(context, exportId, { status: "ready", written });
        context.logger.info("workspace export written", {
          tables: written.tables,
          rows: written.rows,
          bytes: written.bytes,
        });
      } catch (error) {
        const failure = toAppError(error);
        if (failure.kind === "retryable") throw error;
        finish(context, exportId, { status: "failed", code: failure.code });
        context.logger.warn("workspace export failed", { code: failure.code });
      }
    },
  } satisfies EventHandler);
}
