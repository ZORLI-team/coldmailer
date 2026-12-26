/**
 * A company's account notes (CR-124): free text everyone who may see the
 * company shares. Each save is a new version, kept with who saved it and
 * when; saving over a newer version answers 409.
 */
import { createRoute } from "@hono/zod-openapi";
import { THREADS_LABEL } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  NOT_SIGNED_IN,
  missingPermission,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { addNote, removeNote, updateNote } from "../edits.ts";
import { accountsOf } from "./context.ts";
import {
  accountParamsSchema,
  noteChangeSchema,
  noteInputSchema,
  noteParamsSchema,
  noteSchema,
} from "./schemas.ts";
import { noteView } from "./views.ts";

const TAGS = ["companies"];
const forbidden = missingPermission(THREADS_LABEL);
const missing = errorResponse(
  "No such company, or no such note on it (`company.not_found`, `account.note_not_found`).",
);

export const addNoteRoute = defineRoute({
  permission: THREADS_LABEL,
  route: createRoute({
    method: "post",
    path: "/{id}/account/notes",
    operationId: "addAccountNote",
    tags: TAGS,
    summary: "Add a note to the company's account; reply drafts read the newest notes",
    request: { params: accountParamsSchema, body: jsonBody(noteInputSchema) },
    responses: {
      201: jsonResponse("The note, version 1.", noteSchema),
      400: errorResponse("The text is missing or too long."),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: missing,
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const row = await addNote(edit, c.req.valid("param").id, c.req.valid("json").text);
    return c.json(noteView(row), 201);
  },
});

export const updateNoteRoute = defineRoute({
  permission: THREADS_LABEL,
  route: createRoute({
    method: "patch",
    path: "/{id}/account/notes/{noteId}",
    operationId: "updateAccountNote",
    tags: TAGS,
    summary: "Save a new version of a note; earlier versions are kept",
    request: { params: noteParamsSchema, body: jsonBody(noteChangeSchema) },
    responses: {
      200: jsonResponse("The note's new version.", noteSchema),
      400: errorResponse("The text is missing or too long."),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: missing,
      409: errorResponse("Someone saved a newer version first (`account.note_changed`)."),
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const { id, noteId } = c.req.valid("param");
    const row = await updateNote(edit, id, noteId, c.req.valid("json"));
    return c.json(noteView(row), 200);
  },
});

export const removeNoteRoute = defineRoute({
  permission: THREADS_LABEL,
  route: createRoute({
    method: "delete",
    path: "/{id}/account/notes/{noteId}",
    operationId: "removeAccountNote",
    tags: TAGS,
    summary: "Remove a note and its versions",
    request: { params: noteParamsSchema },
    responses: {
      200: jsonResponse("The removed note.", noteSchema),
      401: NOT_SIGNED_IN,
      403: forbidden,
      404: missing,
    },
  }),
  handler: async (c) => {
    const { edit } = await accountsOf(c);
    const { id, noteId } = c.req.valid("param");
    return c.json(noteView(await removeNote(edit, id, noteId)), 200);
  },
});
