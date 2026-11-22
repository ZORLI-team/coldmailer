/** Error codes of research (F-037). */
import { defineErrorCode } from "@ce/core/errors";

export const RESEARCH_ERRORS = Object.freeze({
  companyNotFound: defineErrorCode("research.company_not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such company in this workspace.",
  }),
  personaNotFound: defineErrorCode("research.persona_not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such persona or persona version in this workspace.",
  }),
  alreadyRunning: defineErrorCode("research.already_running", {
    kind: "permanent",
    status: 409,
    description: "This company is being researched already; wait for that run to finish.",
  }),
  workspaceInactive: defineErrorCode("research.workspace_inactive", {
    kind: "permanent",
    status: 409,
    description: "This workspace is archived or not provisioned, so nothing is researched for it.",
  }),
  notStarted: defineErrorCode("research.not_started", {
    kind: "retryable",
    status: 503,
    description: "The research run could not be started; try again in a moment.",
  }),
});
