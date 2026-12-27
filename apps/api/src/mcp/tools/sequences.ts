/**
 * Sequences (T-089, CR-112): the emails a campaign sends and when, read and
 * written through `/v1/sequences` as the person, and the template library's
 * sequences. Saving a sequence sends nothing: running enrolments keep their
 * version, and only a campaign a person launched sends. Enrolling a contact
 * by hand starts email, so no tool does it.
 */
import { idPattern } from "@ce/core/ids";
import { z } from "zod";
import { SEQUENCE_FIELDS, sequenceInputSchema } from "../../features/sequences/http/schemas.ts";
import { startSequenceSchema } from "../../features/templates-library/http/schemas.ts";
import { archivedField, defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";
import { idOf } from "./offers.ts";
import { pageFields, pageQuery } from "./page.ts";
import { templateId } from "./personas.ts";

const SEQUENCE_ID = idPattern("seq");
const sequenceId = z
  .string()
  .regex(SEQUENCE_ID)
  .describe("The sequence's id, from list_sequences.");

export const listSequencesTool = defineOutreachTool({
  name: "list_sequences",
  title: "List sequences",
  description: "Lists the workspace's sequences, newest first, a page at a time.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    ...pageFields(SEQUENCE_FIELDS),
    archived: archivedField,
  }),
  run: ({ archived, ...page }, api) => api.get("/v1/sequences", { archived, ...pageQuery(page) }),
});

export const getSequenceTool = defineOutreachTool({
  name: "get_sequence",
  title: "Read a sequence",
  description:
    "Reads a sequence with the steps (delay in days, subject, body with {{slots}}) of its current (or a named) version.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    sequenceId,
    version: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("A version; the current one by default."),
  }),
  run: async ({ sequenceId: id, version }, api) =>
    linked(await api.get(`/v1/sequences/${id}`, { version }), api.appUrl(APP_PATHS.sequence(id))),
});

export const createSequenceTool = defineOutreachTool({
  name: "create_sequence",
  title: "Create a sequence",
  description:
    "Creates a sequence (its version 1) from a name and its steps. It sends nothing until a person launches a campaign that runs it. Sends no email.",
  access: "write",
  input: z.object({ workspaceId: workspaceField, sequence: sequenceInputSchema }),
  run: async ({ sequence }, api) => {
    const answer = await api.send("POST", "/v1/sequences", sequence);
    return linked(answer, api.appUrl(APP_PATHS.sequence(idOf(answer))));
  },
});

export const updateSequenceTool = defineOutreachTool({
  name: "update_sequence",
  title: "Save a new version of a sequence",
  description:
    "Saves a new version of a sequence with its name and every step; running enrolments keep the version they started with. Pass the version you read: a newer one answers a conflict. Sends no email.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    sequenceId,
    version: z.number().int().positive().describe("The version you read."),
    sequence: sequenceInputSchema,
  }),
  run: async ({ sequenceId: id, version, sequence }, api) =>
    linked(
      await api.send("PUT", `/v1/sequences/${id}`, { ...sequence, version }),
      api.appUrl(APP_PATHS.sequence(id)),
    ),
});

export const listSequenceTemplatesTool = defineOutreachTool({
  name: "list_sequence_templates",
  title: "List sequence templates",
  description: "Lists the template library's sequences every workspace may start from.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    industry: z.string().trim().min(1).optional().describe("Only this industry's templates."),
  }),
  run: ({ industry }, api) => api.get("/v1/template-library/sequences", { industry }),
});

export const startSequenceFromTemplateTool = defineOutreachTool({
  name: "start_sequence_from_template",
  title: "Start a sequence from a template",
  description:
    "Copies a sequence template into the workspace as a new sequence of yours, optionally renamed. Sends no email.",
  access: "write",
  input: z.object({ workspaceId: workspaceField, templateId, ...startSequenceSchema.shape }),
  run: async ({ templateId: id, name }, api) => {
    const answer = await api.send("POST", `/v1/template-library/sequences/${id}/start`, { name });
    return linked(answer, api.appUrl(APP_PATHS.sequence(idOf(answer))));
  },
});
