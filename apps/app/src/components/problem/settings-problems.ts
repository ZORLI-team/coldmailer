/**
 * The settings groups' problem words (CR-139): data and privacy, members who
 * left, booked meetings (CR-158) and sending rules, and the site signals a
 * workspace defines (CR-180), and tasks (CR-185), kept apart so problems.ts stays under
 * FILE_MAX_LINES. PROBLEMS spreads them in.
 */
import type { ProblemWords } from "./problems.ts";

export const SETTINGS_PROBLEMS = {
  tasks: {
    title: "tasks.problemTitle",
    codes: {
      "auth.forbidden": "tasks.forbidden",
      "task.added_by_product": "tasks.addedByProduct",
      "task.not_found": "tasks.notFound",
      "task.changed": "tasks.changed",
      "task.wrong_state": "tasks.wrongState",
      "task.same_work": "tasks.sameWork",
      "task.result_needs_fixing": "tasks.needsFixing",
      "task.note_required": "tasks.noteRequired",
      "task.subject_unknown": "tasks.subjectUnknown",
      "task_agent.not_found": "tasks.agentNotFound",
      "task_type.not_found": "tasks.typeNotFound",
      "task_type.switched_off": "tasks.typeOff",
      "task_type.changed": "tasks.typeChanged",
      "task_type.field_needed": "tasks.typeFieldNeeded",
      "task_type.name_taken": "tasks.typeNameTaken",
      "task_type.too_many": "tasks.tooManyTypes",
      "task_type.guide_full": "tasks.guideFull",
      "task_type.nothing_to_learn": "tasks.nothingToLearn",
      "task_rule.not_found": "tasks.ruleNotFound",
      "task_rule.changed": "tasks.ruleChanged",
      "task_rule.invalid": "tasks.ruleInvalid",
      "task_rule.too_many": "tasks.tooManyRules",
    },
  },
  siteSignals: {
    title: "siteSignals.problemTitle",
    codes: {
      "auth.forbidden": "personas.forbidden",
      "site_signal.not_found": "siteSignals.notFound",
      "site_signal.name_taken": "siteSignals.nameTaken",
      "site_signal.too_many": "siteSignals.tooMany",
      "site_signal.invalid_terms": "siteSignals.invalidTerms",
      "site_signal.in_use": "siteSignals.inUse",
    },
  },
  dataRights: {
    title: "dataRights.problemTitle",
    codes: {
      "auth.forbidden": "dataRights.forbidden",
      "data_rights.person_not_found": "dataRights.personNotFound",
      "data_rights.export_not_yours": "dataRights.exportNotYours",
      "data_rights.export_not_ready": "dataRights.exportNotReady",
    },
  },
  transfers: {
    title: "transfers.problemTitle",
    codes: {
      "auth.forbidden": "transfers.forbidden",
      "ownership.not_awaiting_transfer": "transfers.notAwaiting",
      "ownership.invalid_recipient": "transfers.invalidRecipient",
    },
  },
  booking: {
    title: "trackingDomains.problemTitle",
    codes: {
      "booking.token_refused": "booking.problem.tokenRefused",
      "booking.token_scopes": "booking.problem.tokenScopes",
      "booking.subscribe_refused": "booking.problem.subscribeRefused",
      "booking.calendly_unavailable": "booking.problem.unavailable",
      "booking.already_connected": "booking.problem.alreadyConnected",
      "booking.limit_reached": "booking.problem.limit",
      "booking.not_found": "booking.problem.notFound",
    },
  },
  contactFinding: {
    title: "contactFinding.problemTitle",
    codes: {
      "auth.forbidden": "contactFinding.forbidden",
      "resource.conflict": "contactFinding.conflict",
    },
  },
  company: {
    title: "sending.problemTitle",
    codes: { "auth.forbidden": "sending.forbidden", "validation.invalid_input": "company.invalid" },
  },
  sending: {
    title: "sending.problemTitle",
    codes: {
      "auth.forbidden": "sending.forbidden",
      "setting.over_limit": "sending.overLimit",
      "validation.invalid_input": "sending.invalid",
    },
  },
} as const satisfies Readonly<Record<string, ProblemWords>>;
