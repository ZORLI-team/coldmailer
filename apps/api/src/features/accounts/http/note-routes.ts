/**
 * A company's account notes (CR-124): free text everyone who may see the
 * company shares. Each save is a new version, kept with who saved it and
 * when; saving over a newer version answers 409.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { addNote, removeNote, updateNote } from "../edits.ts";
import { ACCOUNT_UPDATE, accountsOf } from "./context.ts";
import {
  accountParamsSchema,
  noteChangeSchema,
  noteInputSchema,
  noteParamsSchema,
  noteSchema,
} from "./schemas.ts";
import { noteView } from "./views.ts";

const TAGS = ["companies"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const forbidden = errorResponse(`Missing \`${ACCOUNT_UPDATE}\`.`);
const missing = errorResponse(
  "No such company, or no such note on it (`company.not_found`, `account.note_not_found`).",
);

export const addNoteRoute = defineRoute({
  permission: ACCOUNT_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/account/notes",
    operationId: "addAccountNote",
    tags: TAGS,
    summary: "Add a note to the company's account; reply drafts read the newest notes",
    request: { params: accountParamsSchema, body: body(noteInputSchema) },
    responses: {
      201: json("The note, version 1.", noteSchema),
      400: errorResponse("The text is missing or too long."),
      401: signedOut,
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
  permission: ACCOUNT_UPDATE,
  route: createRoute({
    method: "patch",
    path: "/{id}/account/notes/{noteId}",
    operationId: "updateAccountNote",
    tags: TAGS,
    summary: "Save a new version of a note; earlier versions are kept",
    request: { params: noteParamsSchema, body: body(noteChangeSchema) },
    responses: {
      200: json("The note's new version.", noteSchema),
      400: errorResponse("The text is missing or too long."),
      401: signedOut,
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
  permission: ACCOUNT_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}/account/notes/{noteId}",
    operationId: "removeAccountNote",
    tags: TAGS,
    summary: "Remove a note and its versions",
    request: { params: noteParamsSchema },
    responses: {
      200: json("The removed note.", noteSchema),
      401: signedOut,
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
