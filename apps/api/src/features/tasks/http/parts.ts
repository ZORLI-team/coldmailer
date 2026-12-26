/** What the definitions of the task routes share (CR-185). */
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";

export const TAGS = ["tasks"];

export const invalid = errorResponse("A field is missing or not valid.");
export const noTask = errorResponse("No such task, or not yours to see (`task.not_found`).");
export const taskChanged = errorResponse(
  "It changed since you loaded it, or its state does not allow this (`task.changed`, `task.wrong_state`, `task.same_work`, `task_type.changed`).",
);
