/** Answer schemas of improving task types (CR-185). */
import { z } from "@hono/zod-openapi";
import { createTypeSchema } from "./type-schemas.ts";

const count = (description: string) => z.number().int().openapi({ description });

const versionSchema = z
  .object({
    version: z.number().int(),
    content: createTypeSchema,
    changedBy: z.string(),
    changedAt: z.number().int(),
    finished: count("Tasks that ended with this version, their result used or turned down."),
    changed: count("Of those used, the ones a person changed or asked to change."),
    turnedDown: count("Results a person turned down."),
    wentWrong: count("Tasks with a result that a check sent back, or that an agent gave up."),
  })
  .openapi("TaskTypeVersion");

export const versionPageSchema = z
  .object({ items: z.array(versionSchema), next: z.null() })
  .openapi("TaskTypeVersionPage");
