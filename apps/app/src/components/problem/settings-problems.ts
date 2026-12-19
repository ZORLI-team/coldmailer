/**
 * The settings groups' problem words (CR-139): data and privacy, members who
 * left and sending rules, kept apart so problems.ts stays under
 * FILE_MAX_LINES. PROBLEMS spreads them in.
 */
import type { ProblemWords } from "./problems.ts";

export const SETTINGS_PROBLEMS = {
  dataRights: {
    title: "dataRights.problemTitle",
    codes: {
      "auth.forbidden": "dataRights.forbidden",
      "data_rights.person_not_found": "dataRights.personNotFound",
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
  sending: {
    title: "sending.problemTitle",
    codes: {
      "auth.forbidden": "sending.forbidden",
      "setting.over_limit": "sending.overLimit",
      "validation.invalid_input": "sending.invalid",
    },
  },
} as const satisfies Readonly<Record<string, ProblemWords>>;
