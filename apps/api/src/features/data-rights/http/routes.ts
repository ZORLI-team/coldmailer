/**
 * Data rights (F-052), registered at `/v1/exports` and `/v1/people`: ask
 * for an export of the workspace's tables (written by the export job), read
 * where it stands, download its zips, and delete a person everywhere. Every
 * route needs `data.export`; asking, downloading and deleting also need a
 * recent sign-in, and each is audited (AC-F052-3).
 */
import { BRAND } from "@ce/brand";
import { createRoute, z } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { DATA_EXPORT } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  NOT_SIGNED_IN,
  missingPermission,
} from "../../../http/routes/platform/responses.ts";
import { auditLog } from "@ce/db";
import type { ApiRoute } from "../../../http/registry.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { DATA_RIGHTS_ERRORS } from "../errors.ts";
import { exportKey, numbered } from "../export.ts";
import { exportOf, latestExports, requestExport } from "../export-job.ts";
import { workerBilling } from "../../../platform/billing/index.ts";
import { deletePerson } from "../people.ts";
import { dataRightsOf } from "./context.ts";
import {
  deletedPersonSchema,
  deletePersonSchema,
  exportFileSchema,
  exportListSchema,
  exportParamsSchema,
  exportSchema,
} from "./schemas.ts";

const refused = missingPermission(DATA_EXPORT);
const refusedRecent = errorResponse(
  `Missing \`${DATA_EXPORT}\`, or the sign-in is not recent enough.`,
);
const notFound = errorResponse("No export with this id in the workspace.");

type ExportRow = NonNullable<Awaited<ReturnType<typeof exportOf>>>;

/** Whether this member can have the zip: it holds the private mailboxes of who asked for it (CR-223). */
function fileOf(row: ExportRow, userId: string) {
  if (row.status !== "ready") return null;
  if (row.objectKey === null) return "gone" as const;
  return row.requestedBy === userId ? ("ready" as const) : ("not_yours" as const);
}

/** How many zips it has; one from before CR-234 has one and does not say so. */
const filesOf = (row: ExportRow) => (row.status === "ready" ? Math.max(row.files, 1) : row.files);

function exportView(row: ExportRow, userId: string) {
  return {
    id: row.id,
    status: row.status,
    requestedBy: row.requestedBy,
    requestedAt: row.createdAt,
    completedAt: row.completedAt,
    tables: row.tables,
    rows: row.rows,
    bytes: row.bytes,
    files: filesOf(row),
    failureCode: row.failureCode,
    file: fileOf(row, userId),
  };
}

async function foundExport(
  context: Awaited<ReturnType<typeof dataRightsOf>>,
  id: string,
): Promise<ExportRow> {
  const row = await exportOf(context.runtime.db, context.member.workspaceId, id);
  if (row === null) throw new AppError(DATA_RIGHTS_ERRORS.exportNotFound, { details: { id } });
  return row;
}

export const requestExportRoute = defineRoute({
  permission: DATA_EXPORT,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "requestExport",
    tags: ["data-rights"],
    summary: "Export every table of the workspace to zips in R2",
    description:
      "The export job writes them one after another, more than one when the workspace is large; read the export until its status is `ready`.",
    responses: {
      202: jsonResponse("The export, pending.", exportSchema),
      401: NOT_SIGNED_IN,
      403: refusedRecent,
    },
  }),
  handler: async (c) => {
    const context = await dataRightsOf(c);
    const id = await requestExport(
      context.runtime,
      { ...context.member, correlationId: context.correlationId },
      context.logger,
    );
    return c.json(exportView(await foundExport(context, id), context.member.userId), 202);
  },
});

export const listExportsRoute = defineRoute({
  permission: DATA_EXPORT,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listExports",
    tags: ["data-rights"],
    summary: `The workspace's latest exports, newest first (at most EXPORTS_LISTED)`,
    responses: {
      200: jsonResponse("The latest exports.", exportListSchema),
      401: NOT_SIGNED_IN,
      403: refused,
    },
  }),
  handler: async (c) => {
    const context = await dataRightsOf(c);
    const rows = await latestExports(context.runtime.db, context.member.workspaceId);
    return c.json({ items: rows.map((row) => exportView(row, context.member.userId)) }, 200);
  },
});

export const getExportRoute = defineRoute({
  permission: DATA_EXPORT,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getExport",
    tags: ["data-rights"],
    summary: "Where an export stands",
    request: { params: exportParamsSchema },
    responses: {
      200: jsonResponse("The export.", exportSchema),
      401: NOT_SIGNED_IN,
      403: refused,
      404: notFound,
    },
  }),
  handler: async (c) => {
    const context = await dataRightsOf(c);
    return c.json(
      exportView(await foundExport(context, c.req.valid("param").id), context.member.userId),
      200,
    );
  },
});

export const downloadExportRoute = defineRoute({
  permission: DATA_EXPORT,
  recentSignIn: true,
  route: createRoute({
    method: "get",
    path: "/{id}/file",
    operationId: "downloadExport",
    tags: ["data-rights"],
    summary:
      "Download a zip of a ready export (JSON Lines files per table; manifest.json in the last one)",
    description:
      "Only who asked for the export may download it: it holds what is in their own private mailboxes. Anyone else is refused (`data_rights.export_not_yours`) and can ask for an export of their own.",
    request: { params: exportParamsSchema, query: exportFileSchema },
    responses: {
      200: {
        description: "The zip.",
        content: { "application/zip": { schema: z.string().openapi({ format: "binary" }) } },
      },
      401: NOT_SIGNED_IN,
      403: refusedRecent,
      404: notFound,
      409: errorResponse(
        "The export is not ready (`data_rights.export_not_ready`), or has no such file.",
      ),
    },
  }),
  handler: async (c) => {
    const context = await dataRightsOf(c);
    const row = await foundExport(context, c.req.valid("param").id);
    if (row.requestedBy !== context.member.userId)
      throw new AppError(DATA_RIGHTS_ERRORS.exportNotYours);
    const { file } = c.req.valid("query");
    const key = exportKey(context.member.workspaceId, row.id, file);
    const object = row.objectKey === null ? null : await context.blobs.get(key);
    if (row.status !== "ready" || object === null)
      throw new AppError(DATA_RIGHTS_ERRORS.exportNotReady, { details: { status: row.status } });
    const repository = context.runtime.db.forWorkspace(context.member.workspaceId);
    await context.runtime.db.batch([
      repository.insert(auditLog, {
        actor: context.member.userId,
        action: "export.downloaded",
        subject: `export:${row.id}`,
        before: null,
        after: null,
        correlationId: context.correlationId,
      }),
    ]);
    return c.body(object.body, 200, {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${BRAND.slug}-export-${row.id}${numbered(file)}.zip"`,
      "Cache-Control": "no-store",
    });
  },
});

export const deletePersonRoute = defineRoute({
  permission: DATA_EXPORT,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/delete",
    operationId: "deletePerson",
    tags: ["data-rights"],
    summary: "Delete a person everywhere in the workspace, keeping only their suppression hash",
    description:
      "Deletes the contact, their threads and messages, drafts, tracking, enrolments, angles and evidence that quotes them; suppresses each address with reason `deleted`.",
    request: {
      body: jsonBody(deletePersonSchema),
    },
    responses: {
      200: jsonResponse("What was deleted.", deletedPersonSchema),
      400: errorResponse("The body names no person."),
      401: NOT_SIGNED_IN,
      403: refusedRecent,
      404: errorResponse("No such contact (`data_rights.person_not_found`)."),
    },
  }),
  handler: async (c) => {
    const context = await dataRightsOf(c);
    const body = c.req.valid("json");
    const deleted = await deletePerson(context, {
      workspaceId: context.member.workspaceId,
      actor: context.member.userId,
      correlationId: context.correlationId,
      email: body.email ?? null,
      contactId: (body.contactId ?? null) as Id<"ct"> | null,
      researchPages: body.researchPages,
      suppressUnknown: (await workerBilling().mode()) === "self_host",
    });
    return c.json(deleted, 200);
  },
});

export const exportRoutes: readonly ApiRoute[] = [
  requestExportRoute,
  listExportsRoute,
  getExportRoute,
  downloadExportRoute,
];
export const peopleRoutes: readonly ApiRoute[] = [deletePersonRoute];
