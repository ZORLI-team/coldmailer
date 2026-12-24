/** A suggested change to a task type (CR-185), as a part of the task that suggests it. */
import { TASK_FIELD_KINDS, TASK_STATUSES, taskFieldSchema } from "@ce/core/tasks";
import { z } from "@hono/zod-openapi";

const field = z.object({ ...taskFieldSchema.shape, kind: z.enum(TASK_FIELD_KINDS) });

export const suggestionSchema = z
  .object({
    typeId: z.string(),
    typeName: z.string(),
    version: z.number().int().openapi({ description: "The version it is based on." }),
    versionNow: z.number().int().openapi({
      description: "The type's version now; a suggestion for an older one cannot be accepted.",
    }),
    guide: z.object({ before: z.string(), after: z.string() }).nullable(),
    fields: z.array(z.object({ before: field.nullable(), after: field })).openapi({
      description: "The fields it changes; `before` is null for a new one.",
    }),
    cases: z.array(z.object({ id: z.string(), title: z.string(), status: z.enum(TASK_STATUSES) })),
  })
  .openapi("TaskTypeSuggestion");
