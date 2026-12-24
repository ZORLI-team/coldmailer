/** Request and answer schemas of the rules that add tasks (CR-185). */
import { TASK_RULE_STEPS_MAX } from "@ce/core/constants";
import { TASK_RULE_OUTCOMES, taskRuleContentSchema, taskRuleStepSchema } from "@ce/core/tasks";
import { z } from "@hono/zod-openapi";
import { idOf } from "./schemas.ts";

export const ruleParamsSchema = z.object({ ruleId: idOf("trl") });

const step = z.strictObject(taskRuleStepSchema.shape).openapi("TaskRuleStep", {
  description:
    "One task the rule adds. `title` and `details` may name {person}, {company}, {label} and {date}. `after` lists the steps before it, from 0, whose results it waits for. `userId` is the person who does it; null for any agent.",
});
/** Built here again, as only a schema made with this `z` can carry its OpenAPI name. */
const content = z.strictObject({
  ...taskRuleContentSchema.shape,
  steps: z.array(step).min(1).max(TASK_RULE_STEPS_MAX),
});

export const createRuleSchema = content
  .extend({
    on: z.boolean().default(false).openapi({ description: "Whether it runs from now on." }),
  })
  .openapi("CreateTaskRule");

export const changeRuleSchema = content
  .partial()
  .extend({
    version: z.number().int().positive().openapi({
      description: "The version you loaded; a change that came between is refused.",
    }),
    on: z.boolean().optional(),
    remove: z.boolean().optional().openapi({
      description: "Removes the rule for good. Tasks it added stay.",
    }),
  })
  .openapi("ChangeTaskRule");

export const ruleSchema = content
  .extend({
    id: z.string(),
    key: z.string(),
    version: z.number().int(),
    on: z.boolean(),
    changedBy: z.string(),
    changedAt: z.number().int(),
    today: z.number().int().openapi({
      description: "Runs that added tasks in the last 24 hours, as `perDay` counts them.",
    }),
    last: z
      .object({ outcome: z.enum(TASK_RULE_OUTCOMES), at: z.number().int() })
      .nullable()
      .openapi({ description: "The last thing that started it, and what came of it." }),
  })
  .openapi("TaskRule");

export const rulePageSchema = z
  .object({ items: z.array(ruleSchema), next: z.null() })
  .openapi("TaskRulePage");
