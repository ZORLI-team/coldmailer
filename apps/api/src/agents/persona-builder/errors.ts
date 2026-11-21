/** Error codes of the persona agent (F-034, AC-F034-3). */
import { defineErrorCode } from "@ce/core/errors";

export const PERSONA_AGENT_ERRORS = Object.freeze({
  replyFailed: defineErrorCode("persona_agent.reply_failed", {
    kind: "permanent",
    status: 422,
    description:
      "The agent could not answer with a usable persona draft; say it another way, or check Settings: models.",
  }),
  busy: defineErrorCode("persona_agent.busy", {
    kind: "permanent",
    status: 409,
    description: "The agent is still answering your last message; wait for its answer, then send.",
  }),
});
