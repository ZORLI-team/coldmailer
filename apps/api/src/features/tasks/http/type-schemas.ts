/** Request and answer schemas of task types (CR-185). */
import { TASK_APPROVALS, taskTypeContentSchema } from "@ce/core/tasks";
import { z } from "@hono/zod-openapi";
import { idOf } from "./schemas.ts";

export const typeParamsSchema = z.object({ typeId: idOf("tty") });

/** Built here again, as only a schema made with this `z` can carry its OpenAPI name. */
const content = z.strictObject(taskTypeContentSchema.shape);

export const createTypeSchema = content.openapi("CreateTaskType");

export const changeTypeSchema = content
  .partial()
  .extend({
    version: z.number().int().positive().openapi({
      description: "The version you loaded; a change that came between is refused.",
    }),
    on: z.boolean().optional().openapi({
      description: "Whether tasks of this type can be added. Those there already go on.",
    }),
  })
  .openapi("ChangeTaskType");

export const typeSchema = content
  .extend({
    id: z.string(),
    key: z.string(),
    version: z.number().int(),
    on: z.boolean(),
    addable: z.boolean().openapi({
      description:
        "Whether people and agents add tasks of this type; others are added by the product, for a reply or a company.",
    }),
    needed: z.array(z.string()).openapi({
      description: "Fields whose answers the product acts on: their kind and choices stay.",
    }),
    approval: z.enum(TASK_APPROVALS),
    changedBy: z.string(),
    changedAt: z.number().int(),
  })
  .openapi("TaskType");

export const typePageSchema = z
  .object({ items: z.array(typeSchema), next: z.null() })
  .openapi("TaskTypePage");
