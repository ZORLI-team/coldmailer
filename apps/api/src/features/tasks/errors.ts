/** Error codes of the task system (CR-185), for people and for the calls that are not a task's own answer. */
import { defineErrorCode } from "@ce/core/errors";

export const TASK_ERRORS = Object.freeze({
  notFound: defineErrorCode("task.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such task in this workspace, or you may not see it.",
  }),
  addedByProduct: defineErrorCode("task.added_by_product", {
    kind: "permanent",
    status: 422,
    description:
      "The product adds the tasks of this type itself. Choose another type for work of your own.",
  }),
  changed: defineErrorCode("task.changed", {
    kind: "permanent",
    status: 409,
    description: "This task changed since you loaded it. Load it again, then decide.",
  }),
  wrongState: defineErrorCode("task.wrong_state", {
    kind: "permanent",
    status: 409,
    description: "This cannot be done to a task in its present state.",
  }),
  sameWork: defineErrorCode("task.same_work", {
    kind: "permanent",
    status: 409,
    description: "The same work is already in the list as another unfinished task.",
  }),
  resultNeedsFixing: defineErrorCode("task.result_needs_fixing", {
    kind: "permanent",
    status: 422,
    description: "Some fields of the result need fixing.",
  }),
  noteRequired: defineErrorCode("task.note_required", {
    kind: "permanent",
    status: 422,
    description: "Say what to change, or why, so the next attempt can do better.",
  }),
  subjectUnknown: defineErrorCode("task.subject_unknown", {
    kind: "permanent",
    status: 422,
    description: "The company, person or conversation named is not one you can see here.",
  }),
  chainTooLong: defineErrorCode("task.chain_too_long", {
    kind: "permanent",
    status: 422,
    description:
      "Too many tasks would wait for each other in a row (TASK_CHAIN_MAX). Make fewer steps of them.",
  }),
  waitsForOtherMail: defineErrorCode("task.waits_for_other_mail", {
    kind: "permanent",
    status: 422,
    description: "A task may only wait for tasks that use the mail of one and the same mailbox.",
  }),
  agentNotFound: defineErrorCode("task_agent.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such agent in this workspace.",
  }),
  typeNotFound: defineErrorCode("task_type.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such task type in this workspace.",
  }),
  typeOff: defineErrorCode("task_type.switched_off", {
    kind: "permanent",
    status: 409,
    description: "This task type is switched off. Switch it on first, or use another type.",
  }),
  typeChanged: defineErrorCode("task_type.changed", {
    kind: "permanent",
    status: 409,
    description: "This task type changed since you loaded it. Load it again, then change it.",
  }),
  typeFieldNeeded: defineErrorCode("task_type.field_needed", {
    kind: "permanent",
    status: 422,
    description:
      "This type's result is used for replies, so these fields stay, with their kind and choices. Everything else can change.",
  }),
  ruleNotFound: defineErrorCode("task_rule.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such rule in this workspace.",
  }),
  ruleChanged: defineErrorCode("task_rule.changed", {
    kind: "permanent",
    status: 409,
    description: "This rule changed since you loaded it. Load it again, then change it.",
  }),
  ruleInvalid: defineErrorCode("task_rule.invalid", {
    kind: "permanent",
    status: 422,
    description: "This rule cannot run as it is. The details name each part to correct.",
  }),
  tooManyRules: defineErrorCode("task_rule.too_many", {
    kind: "permanent",
    status: 422,
    description: "The workspace has as many rules as it may. Change or remove one you do not use.",
  }),
  guideFull: defineErrorCode("task_type.guide_full", {
    kind: "permanent",
    status: 422,
    description:
      "The type's guide has no room for this note. Shorten the guide first, or decide without adding it.",
  }),
  nothingToLearn: defineErrorCode("task_type.nothing_to_learn", {
    kind: "permanent",
    status: 422,
    description:
      "No finished task of this type was changed, turned down or went wrong yet, so there is nothing to learn from.",
  }),
  typeNameTaken: defineErrorCode("task_type.name_taken", {
    kind: "permanent",
    status: 409,
    description: "Another task type of this workspace already has this name.",
  }),
  tooManyTypes: defineErrorCode("task_type.too_many", {
    kind: "permanent",
    status: 422,
    description: "The workspace has as many task types as it may (TASK_TYPES_MAX).",
  }),
});
