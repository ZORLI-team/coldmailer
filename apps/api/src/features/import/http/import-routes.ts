/**
 * Imports (AC-F036-1, AC-F036-2): preview a CSV or a domain list (the
 * guessed or chosen column mapping, and what would be added and skipped,
 * with reasons; nothing is saved), import it, and read past imports.
 * Previewing and importing need `campaigns.launch`; reading
 * `resources.read`.
 */
import { createRoute } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { IMPORT_ERRORS } from "../errors.ts";
import { previewImport, runImport } from "../importing.ts";
import type { SkipReason } from "../rows.ts";
import { findImport, recentImports } from "../store.ts";
import { IMPORT_PROSPECTS, importsOf, RESOURCES_READ } from "./context.ts";
import {
  importInputSchema,
  importListSchema,
  importParamsSchema,
  importSchema,
  previewSchema,
} from "./schemas.ts";
import { importView } from "./views.ts";

const TAGS = ["imports"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const body = { required: true, content: { "application/json": { schema: importInputSchema } } };
const refusals = {
  400: errorResponse("The body is missing a field, or a value is too long."),
  401: errorResponse("Not signed in."),
  403: errorResponse(`Missing \`${IMPORT_PROSPECTS}\`.`),
  422: errorResponse(
    "The CSV cannot be read, has too many rows or columns, or the mapping is wrong (`import.*`).",
  ),
};

export const previewImportRoute = defineRoute({
  permission: IMPORT_PROSPECTS,
  route: createRoute({
    method: "post",
    path: "/preview",
    operationId: "previewImport",
    tags: TAGS,
    summary: "What an import would add and skip, with reasons; nothing is saved",
    request: { body },
    responses: { 200: json("The mapping and the outcome.", previewSchema), ...refusals },
  }),
  handler: async (c) => {
    const { member, db } = await importsOf(c);
    const preview = await previewImport(db, member.workspaceId, c.req.valid("json"));
    return c.json(
      {
        ...preview,
        columns: preview.columns.map((column) => ({ ...column, samples: [...column.samples] })),
        skipped: preview.skipped.map((entry) => ({ ...entry, reason: entry.reason as SkipReason })),
      },
      200,
    );
  },
});

export const runImportRoute = defineRoute({
  idempotent: true,
  permission: IMPORT_PROSPECTS,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "runImport",
    tags: TAGS,
    summary: "Import companies and people from a CSV or a domain list",
    request: { body },
    responses: {
      201: json("The import: what it added, and each skipped row with its reason.", importSchema),
      ...refusals,
      409: errorResponse(
        "Another import added one of these companies at the same moment; try again.",
      ),
    },
  }),
  handler: async (c) => {
    const { member, db, runtime } = await importsOf(c);
    const saved = await runImport(
      { db, newId: runtime.newId, workspaceId: member.workspaceId, userId: member.userId },
      c.req.valid("json"),
    );
    return c.json(importView(saved), 201);
  },
});

export const listImportsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listImports",
    tags: TAGS,
    summary: "The workspace's latest imports, newest first",
    responses: {
      200: json("The latest imports.", importListSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
    },
  }),
  handler: async (c) => {
    const { member, db } = await importsOf(c);
    return c.json({ items: (await recentImports(db, member.workspaceId)).map(importView) }, 200);
  },
});

export const getImportRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getImport",
    tags: TAGS,
    summary: "One import and the rows it skipped",
    request: { params: importParamsSchema },
    responses: {
      200: json("The import.", importSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: errorResponse("No such import in this workspace (`import.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { member, db } = await importsOf(c);
    const row = await findImport(db, member.workspaceId, c.req.valid("param").id);
    if (row === null) throw new AppError(IMPORT_ERRORS.importNotFound);
    return c.json(importView(row), 200);
  },
});
