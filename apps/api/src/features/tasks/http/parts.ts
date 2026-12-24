/** What the definitions of the task routes share (CR-185). */
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";

/** Reading tasks, types and agents. */
export const READ = "resources.read";
/** Adding and doing tasks, and changing types: what teaches agents about the product, as offers do. */
export const WORK = "offers.update";
/** Deciding on a result, as on an email. */
export const DECIDE = "drafts.approve";
export const TAGS = ["tasks"];

export const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
export const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
export const signedOut = errorResponse("Not signed in.");
export const forbidden = (permission: string) => errorResponse(`Missing \`${permission}\`.`);
export const invalid = errorResponse("A field is missing or not valid.");
export const noTask = errorResponse("No such task, or not yours to see (`task.not_found`).");
export const taskChanged = errorResponse(
  "It changed since you loaded it, or its state does not allow this (`task.changed`, `task.wrong_state`, `task.same_work`, `task_type.changed`).",
);
