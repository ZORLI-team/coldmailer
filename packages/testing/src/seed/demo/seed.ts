/**
 * `seedDemoDatabase(db)`: puts the running example into the demo workspace
 * through the scoped repository (T-071). It runs every writer in
 * `DEMO_WRITERS` and commits their rows and events as one D1 batch. Running
 * it again changes nothing that matters: the ids are deterministic, the
 * workspace is provisioned only once, and the other rows are rewritten.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createIdFactory, idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { eq, settings, type Database } from "@ce/db";
import { z } from "zod";
import { buildDemoData, DEMO_EPOCH, demoDataAt } from "./build.ts";
import { demoTarget, type DemoTarget } from "./target.ts";
import type { DemoData } from "./types.ts";
import {
  DEMO_NOT_STORED_YET,
  DEMO_WRITERS,
  DIRECTORY_SECTION_PREFIX,
  WORKSPACE_SECTION,
  type DemoWriter,
} from "./writers.ts";

export interface SeedDemoOptions {
  /** The workspace to seed; the fake BuildBase's founder workspace by default. */
  target?: DemoTarget;
  /** The clock for provisioning times and event ids; Date.now by default. */
  now?: () => number;
  writers?: readonly DemoWriter[];
}

export interface SeedDemoResult {
  workspaceId: Id<"ws">;
  buildBaseWorkspaceId: string;
  /** True when this run provisioned the workspace. */
  provisioned: boolean;
  /** Rows (and events) each writer wrote. */
  written: { writer: string; rows: number }[];
  /** Parts of the example no table holds yet. */
  notStoredYet: readonly (keyof DemoData)[];
  data: DemoData;
}

const directoryEntrySchema = z.object({ workspaceId: idSchema("ws") });
const workspaceRecordSchema = z.object({ status: z.enum(["active", "archived"]) });

/** The `ws_` id a fresh seed gives the demo workspace: the same on every run. */
export function demoWorkspaceId(): Id<"ws"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(0) })("ws");
}

async function provisionedWorkspace(db: Database, target: DemoTarget): Promise<Id<"ws"> | null> {
  const [entry] = await db.forInstance().select(settings, {
    where: eq(settings.section, `${DIRECTORY_SECTION_PREFIX}${target.buildBaseWorkspaceId}`),
    limit: 1,
  });
  if (entry === undefined) return null;
  const { workspaceId } = parseWith(directoryEntrySchema, entry.value, {
    source: "workspace directory",
  });
  const [record] = await db
    .forWorkspace(workspaceId)
    .select(settings, { where: eq(settings.section, WORKSPACE_SECTION), limit: 1 });
  const status =
    record === undefined
      ? undefined
      : parseWith(workspaceRecordSchema, record.value, { source: "workspace record" }).status;
  if (status !== "active")
    throw new AppError(CORE_ERRORS.conflict, {
      message: "The demo workspace is archived; the demo is not seeded into it.",
    });
  return workspaceId;
}

export async function seedDemoDatabase(
  db: Database,
  options: SeedDemoOptions = {},
): Promise<SeedDemoResult> {
  const target = options.target ?? demoTarget();
  const now = (options.now ?? Date.now)();
  const existing = await provisionedWorkspace(db, target);
  const workspaceId = existing ?? demoWorkspaceId();
  const data = demoDataAt(buildDemoData({ sender: target.owner }), now);
  const newId = createIdFactory({ now: () => now });
  const uow = db.forWorkspace(workspaceId).unitOfWork();
  const context = {
    db,
    uow,
    workspaceId,
    newWorkspace: existing === null,
    target,
    data,
    now,
    correlationId: newId("cor"),
    newId,
  };
  const written = (options.writers ?? DEMO_WRITERS).map((writer) => ({
    writer: writer.name,
    rows: writer.write(context),
  }));
  await uow.commit();
  return {
    workspaceId,
    buildBaseWorkspaceId: target.buildBaseWorkspaceId,
    provisioned: existing === null,
    written,
    notStoredYet: DEMO_NOT_STORED_YET,
    data,
  };
}
