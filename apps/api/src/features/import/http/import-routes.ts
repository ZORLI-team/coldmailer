/**
 * Imports (AC-F036-1, AC-F036-2): preview a CSV or a domain list (the
 * guessed or chosen column mapping, and what would be added and skipped,
 * with reasons; nothing is saved), import it, and read past imports.
 * Previewing and importing need `campaigns.launch`; reading
 * `resources.read`.
 */
import { itemsOf } from "../../../http/lists/index.ts";
import { createRoute } from "@hono/zod-openapi";
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { CAMPAIGNS_LAUNCH, RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, jsonBody, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../../approval/written.ts";
import { IMPORT_ERRORS } from "../errors.ts";
import { previewImport, runImport } from "../importing.ts";
import type { SkipReason } from "../skip-reasons.ts";
import { findImport, recentImports } from "../store.ts";
import { importsOf } from "./context.ts";
import {
  importInputSchema,
  importListSchema,
  importParamsSchema,
  importSchema,
  previewSchema,
  undoneImportSchema,
} from "./schemas.ts";
import { undoImport } from "../undo.ts";
import { importView } from "./views.ts";

const TAGS = ["imports"];
const body = jsonBody(importInputSchema);
const refusals = {
  400: errorResponse("The body is missing a field, or a value is too long."),
  ...signInRefusals(CAMPAIGNS_LAUNCH),
  422: errorResponse(
    "The CSV cannot be read, has too many rows or columns, or the mapping is wrong (`import.*`).",
  ),
};

export const previewImportRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/preview",
    operationId: "previewImport",
    tags: TAGS,
    summary: "What an import would add and skip, with reasons; nothing is saved",
    request: { body },
    responses: { 200: jsonResponse("The mapping and the outcome.", previewSchema), ...refusals },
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
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "runImport",
    tags: TAGS,
    summary: "Import companies and people from a CSV or a domain list",
    description: `Up to ${String(IMPORT_ROWS_MAX)} rows are in when this answers. A longer file is imported in the background: the answer's \`status\` is \`running\`; read \`getImport\` until it is \`done\` or \`failed\`.`,
    request: { body },
    responses: {
      201: jsonResponse(
        "The import: what it added, and each skipped row with its reason.",
        importSchema,
      ),
      ...refusals,
      409: errorResponse(
        "Another import added one of these companies at the same moment; try again.",
      ),
    },
  }),
  handler: async (c) => {
    const { member, db, runtime } = await importsOf(c);
    const saved = await runImport(
      {
        db,
        runtime,
        logger: c.get("logger"),
        blobs: c.env.BLOBS,
        newId: runtime.newId,
        workspaceId: member.workspaceId,
        userId: member.userId,
        correlationId: c.get("correlationId"),
        byAgent: c.req.header(WRITTEN_BY_HEADER) === AGENT_WRITER,
      },
      c.req.valid("json"),
    );
    return c.json(importView(saved), 201);
  },
});

export const listImportsRoute = defineRoute({
  chooses: itemsOf(importListSchema),
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listImports",
    tags: TAGS,
    summary: "The workspace's latest imports, newest first",
    responses: {
      200: jsonResponse("The latest imports.", importListSchema),
      ...signInRefusals(RESOURCES_READ),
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
      200: jsonResponse("The import.", importSchema),
      ...signInRefusals(RESOURCES_READ),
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

export const undoImportRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/{id}/undo",
    operationId: "undoImport",
    tags: TAGS,
    summary: "Archive the companies an import added",
    description: `Up to ${String(IMPORT_ROWS_MAX)} companies a call; ask again until \`left\` is 0. They leave the lists, are kept whole and can be restored. People the import added to companies that were there before stay.`,
    request: { params: importParamsSchema },
    responses: {
      200: jsonResponse("What was archived, and what is left or stays.", undoneImportSchema),
      ...signInRefusals(CAMPAIGNS_LAUNCH),
      404: errorResponse("No such import in this workspace (`import.not_found`)."),
      409: errorResponse("The import is not finished (`import.still_running`)."),
    },
  }),
  handler: async (c) => {
    const { member, db, runtime } = await importsOf(c);
    const context = {
      db,
      now: runtime.now,
      logger: c.get("logger"),
      correlationId: c.get("correlationId"),
      member,
    };
    return c.json(await undoImport(context, c.req.valid("param").id), 200);
  },
});
