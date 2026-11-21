/** Error codes of the event catalog. A queue consumer reads them as poison instead (`parseEvent`). */
import { defineErrorCode } from "../errors/codes.ts";

export const EVENT_ERRORS = Object.freeze({
  invalidDefinition: defineErrorCode("event.invalid_definition", {
    kind: "permanent",
    status: 500,
    description: "An event definition is malformed or registered twice.",
  }),
  unregisteredType: defineErrorCode("event.unregistered_type", {
    kind: "permanent",
    status: 500,
    description: "This event type and version are not in the event catalog.",
  }),
  invalidEnvelope: defineErrorCode("event.invalid_envelope", {
    kind: "permanent",
    status: 500,
    description: "The event envelope is not valid.",
  }),
  invalidPayload: defineErrorCode("event.invalid_payload", {
    kind: "permanent",
    status: 500,
    description: "The event payload does not match its schema.",
  }),
});
