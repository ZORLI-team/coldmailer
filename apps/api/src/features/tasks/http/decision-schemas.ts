/** What a person sends to decide on a task, or to finish it themselves (CR-185). */
import { z } from "@hono/zod-openapi";
import { TASK_ACTIONS } from "../decide.ts";
import { answerInputs, note, version } from "./schemas.ts";

export const decisionSchema = z
  .strictObject({
    action: z.enum(TASK_ACTIONS),
    version,
    note: note.optional().openapi({
      description: "Needed to ask for changes and to reject; the next agent reads it.",
    }),
    always: z.boolean().optional().openapi({
      description:
        "With `ask_changes` or `reject`: the note joins the type's guide, for every task from now on. Needs `offers.update`.",
    }),
  })
  .openapi("TaskDecision");

export const finishSchema = z
  .strictObject({ version, fields: answerInputs, note: note.optional() })
  .openapi("FinishTask");
