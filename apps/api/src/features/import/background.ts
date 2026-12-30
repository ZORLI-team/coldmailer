/**
 * Large imports (CR-232). A file with more than IMPORT_ROWS_MAX rows is read
 * once, when it is asked for; what its rows say goes to R2 in parts of that
 * many rows (`imports/<workspace>/<import>/<part>.json`), and the queue
 * imports one part per event, in the file's order. Each part is compared
 * with the workspace as it is by then and lands whole, with the import's
 * counts, in the handler's batch, so a repeated event adds nothing twice.
 * Another import adding the same company at the same moment makes the part
 * start over. An import that cannot go on is `failed`; what it added stays.
 */
import { IMPORT_ROWS_MAX, IMPORT_SKIPS_KEPT, RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createEvent, getEvent, type EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { parseWith } from "@ce/core/validation";
import { and, eq, imports } from "@ce/db";
import { z } from "zod";
import { WORKSPACE_BLOBS, workerBlobs, workerEnv, type BlobsSource } from "../../config/index.ts";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventHandler, FollowUpFactory, HandlerContext } from "../../events/registry.ts";
import { createEventRuntime, type EventRuntime } from "../../events/runtime.ts";
import { partsOf } from "./chunks.ts";
import { IMPORT_ERRORS } from "./errors.ts";
import { planImport } from "./plan.ts";
import type { Candidates } from "./rows.ts";
import { additionsOf, findImport, importOf, type ImportRecord, type ImportRow } from "./store.ts";

export const IMPORT_PART_HANDLER = "import.part_saver";
export const IMPORT_FINISH_HANDLER = "import.finisher";

/** Parts written to R2 at a time. */
const WRITES_AT_ONCE = 5;

export interface LargeImportContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly blobs: R2Bucket;
  readonly workspaceId: Id<"ws">;
  readonly userId: string;
  readonly correlationId: string;
}

const partKey = (workspaceId: string, importId: string, part: number) =>
  `${WORKSPACE_BLOBS.imports}${workspaceId}/${importId}/${String(part)}.json`;

const range = (length: number) => Array.from({ length }, (_, at) => at);

/** The candidates by the part their row is in. */
export function candidateParts(candidates: Candidates, rows: number): Candidates[] {
  const parts = range(Math.ceil(rows / IMPORT_ROWS_MAX)).map(() => ({
    companies: [] as Candidates["companies"][number][],
    contacts: [] as Candidates["contacts"][number][],
    skipped: [] as Candidates["skipped"][number][],
  }));
  const partOf = ({ row }: { row: number }) => parts[Math.floor((row - 1) / IMPORT_ROWS_MAX)];
  for (const each of candidates.companies) partOf(each)?.companies.push(each);
  for (const each of candidates.contacts) partOf(each)?.contacts.push(each);
  for (const each of candidates.skipped) partOf(each)?.skipped.push(each);
  return parts;
}

/** Stores the parts and asks the queue for the first; answers the import, `running`. */
export async function startLargeImport(
  context: LargeImportContext,
  candidates: Candidates,
  record: ImportRecord,
): Promise<ImportRow> {
  const { runtime, logger, blobs, workspaceId, userId, correlationId } = context;
  const importId = runtime.newId("cor");
  const parts = candidateParts(candidates, record.rows);
  for (const some of partsOf([...parts.entries()], WRITES_AT_ONCE))
    await Promise.all(
      some.map(([at, part]) => blobs.put(partKey(workspaceId, importId, at), JSON.stringify(part))),
    );
  const event = createEvent(
    getEvent("import.requested", 1),
    {
      workspaceId,
      subject: `import:${importId}`,
      actor: userId,
      correlationId,
      payload: { importId, rows: record.rows, parts: parts.length },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  const workspace = runtime.db.forWorkspace(workspaceId);
  const uow = workspace.unitOfWork().add(
    workspace.insert(imports, {
      id: importId,
      ...record,
      companiesAdded: 0,
      contactsAdded: 0,
      skipped: [],
      skippedCount: 0,
      importedBy: userId,
      status: "running",
      parts: parts.length,
      partsDone: 0,
    }),
  );
  await commitAndDispatch(runtime, uow, [event], logger);
  return await importOf(runtime.db, workspaceId, importId);
}

const payload = z.object({
  importId: idSchema("cor"),
  part: z.number().int().default(0),
  tries: z.number().int().default(0),
});
const read = (event: EventEnvelope) =>
  parseWith(payload, event.payload, { source: `${event.type} payload` });

const completed = (importId: Id<"cor">, followUp: FollowUpFactory, failureCode: string | null) =>
  followUp("import.completed", {
    subject: `import:${importId}`,
    payload: { importId, status: failureCode === null ? "done" : "failed", failureCode },
  });

export interface ImportPartDeps extends BlobsSource {
  readonly runtime: () => Promise<EventRuntime>;
}

const workerDeps: ImportPartDeps = Object.freeze({
  ...workerBlobs,
  runtime: async () => createEventRuntime(await workerEnv()),
});

/** Imports one part and asks for the next. */
export function importPartSaver(deps: ImportPartDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: IMPORT_PART_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { workspaceId } = event;
      if (workspaceId === null) return;
      const { importId, part } = read(event);
      const { db, newId, now } = await deps.runtime();
      const row = await findImport(db, workspaceId, importId);
      if (row?.status !== "running" || row.partsDone !== part) return;
      const file = await (await deps.blobs()).get(partKey(workspaceId, importId, part));
      if (file === null) throw new AppError(IMPORT_ERRORS.partMissing);
      const plan = await planImport(db, workspaceId, await file.json<Candidates>());
      const added = await additionsOf(
        { workspace: context.repository, newId, workspaceId, userId: row.importedBy },
        plan,
        { importId, source: row.source, now: now() },
      );
      for (const query of added.queries) context.add(query);
      const last = part + 1 === row.parts;
      context.add(
        context.repository.update(
          imports,
          {
            companiesAdded: row.companiesAdded + added.companies,
            contactsAdded: row.contactsAdded + added.contacts,
            skipped: [...row.skipped, ...plan.skipped].slice(0, IMPORT_SKIPS_KEPT),
            skippedCount: (row.skippedCount ?? 0) + plan.skipped.length,
            partsDone: part + 1,
            status: last ? "done" : "running",
          },
          and(eq(imports.id, importId), eq(imports.partsDone, part)),
        ),
      );
      context.emit(
        last
          ? completed(importId, context.followUp, null)
          : context.followUp("import.continued", {
              subject: `import:${importId}`,
              payload: { importId, part: part + 1, tries: 0 },
            }),
      );
    },
    onPermanentFailure(event: EventEnvelope, error: AppError, followUp: FollowUpFactory) {
      const { importId, part, tries } = read(event);
      const meets = error.code === CORE_ERRORS.conflict.code;
      if (!meets || tries >= RETRY_DELAYS_SECONDS.length)
        return [completed(importId, followUp, error.code)];
      return [
        followUp("import.continued", {
          subject: `import:${importId}`,
          payload: { importId, part, tries: tries + 1 },
        }),
      ];
    },
    onExhausted(event: EventEnvelope, context: HandlerContext) {
      const { importId } = read(event);
      context.emit(completed(importId, context.followUp, CORE_ERRORS.unavailable.code));
      return Promise.resolve(true);
    },
  } satisfies EventHandler);
}

/** Once an import ended: says so when it stopped part way, and deletes its parts. */
export function importFinisher(deps: BlobsSource = workerBlobs): EventHandler {
  return Object.freeze({
    name: IMPORT_FINISH_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { workspaceId } = event;
      if (workspaceId === null) return;
      const { importId } = read(event);
      const failureCode = event.payload["failureCode"];
      const [row] = await context.repository.select(imports, {
        where: eq(imports.id, importId),
        limit: 1,
      });
      if (row === undefined) return;
      if (typeof failureCode === "string")
        context.add(
          context.repository.update(
            imports,
            { status: "failed", failureCode },
            and(eq(imports.id, importId), eq(imports.status, "running")),
          ),
        );
      const keys = range(row.parts).map((part) => partKey(workspaceId, importId, part));
      await (await deps.blobs()).delete(keys);
    },
  } satisfies EventHandler);
}
