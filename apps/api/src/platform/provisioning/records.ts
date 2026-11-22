/**
 * Where provisioning keeps a workspace (F-012). There is no workspaces table
 * (T-015 adds none): the two records are rows of the versioned `settings`
 * table, under section keys no settings registry defines, so the settings
 * API can neither read nor change them.
 *
 * - The directory entry, instance-wide, section `workspace_directory:<BuildBase id>`:
 *   our `ws_` id for a BuildBase workspace. The unique index on an instance
 *   section makes provisioning happen exactly once (AC-F012-1).
 * - The workspace record, in the workspace, section `workspace`: its
 *   BuildBase id and whether it is active or archived (AC-F012-2).
 */
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { eq, settings, type Database, type Row } from "@ce/db";
import { z } from "zod";
import { buildBaseWorkspaceIdSchema } from "../buildbase/workspaces.ts";

export const DIRECTORY_SECTION_PREFIX = "workspace_directory:";
export const WORKSPACE_SECTION = "workspace";
/** The audit and event actor of changes BuildBase's webhooks make. */
export const BUILDBASE_ACTOR = "buildbase";

export const directoryEntrySchema = z.strictObject({ workspaceId: idSchema("ws") });

export const workspaceRecordSchema = z.strictObject({
  buildBaseWorkspaceId: buildBaseWorkspaceIdSchema,
  status: z.enum(["active", "archived"]),
  provisionedAt: z.number().int(),
  archivedAt: z.number().int().nullable(),
});
export type WorkspaceRecord = z.infer<typeof workspaceRecordSchema>;

export interface StoredWorkspace {
  workspaceId: Id<"ws">;
  record: WorkspaceRecord;
  version: number;
}

type SettingRow = Row<typeof settings>;

export function directorySection(buildBaseWorkspaceId: string): string {
  return `${DIRECTORY_SECTION_PREFIX}${buildBaseWorkspaceId}`;
}

async function firstRow(rows: PromiseLike<SettingRow[]>): Promise<SettingRow | undefined> {
  const [row] = await rows;
  return row;
}

/** Our id for a BuildBase workspace, whatever its status, or null when it was never provisioned. */
export async function directoryEntry(
  db: Database,
  buildBaseWorkspaceId: string,
): Promise<Id<"ws"> | null> {
  const row = await firstRow(
    db.forInstance().select(settings, {
      where: eq(settings.section, directorySection(buildBaseWorkspaceId)),
      limit: 1,
    }),
  );
  if (row === undefined) return null;
  return parseWith(directoryEntrySchema, row.value, { source: "workspace directory" }).workspaceId;
}

/** The workspace's record, or null when the workspace was never provisioned. */
export async function workspaceRecord(
  db: Database,
  workspaceId: Id<"ws">,
): Promise<StoredWorkspace | null> {
  const row = await firstRow(
    db.forWorkspace(workspaceId).select(settings, {
      where: eq(settings.section, WORKSPACE_SECTION),
      limit: 1,
    }),
  );
  if (row === undefined) return null;
  const record = parseWith(workspaceRecordSchema, row.value, { source: "workspace record" });
  return { workspaceId, record, version: row.version };
}

/** The workspace a BuildBase id maps to, with its record; null when not provisioned. */
export async function storedWorkspace(
  db: Database,
  buildBaseWorkspaceId: string,
): Promise<StoredWorkspace | null> {
  const workspaceId = await directoryEntry(db, buildBaseWorkspaceId);
  return workspaceId === null ? null : workspaceRecord(db, workspaceId);
}
