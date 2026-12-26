/** Error codes of the event bus runtime (F-005). */
import { defineErrorCode } from "@ce/core/errors";

export const EVENT_BUS_ERRORS = Object.freeze({
  invalidHandler: defineErrorCode("event.invalid_handler", {
    kind: "permanent",
    status: 500,
    description: "An event handler is malformed or registered twice for one event type.",
  }),
  retriesExhausted: defineErrorCode("event.retries_exhausted", {
    kind: "poison",
    status: 500,
    description: "The message ran out of retries before every handler finished.",
  }),
  notFinished: defineErrorCode("event.not_finished", {
    kind: "permanent",
    status: 500,
    description: "A handler out of retries had nothing it could finish.",
  }),
  notReplayable: defineErrorCode("dead_letter.not_replayable", {
    kind: "permanent",
    status: 409,
    description: "This dead letter has no readable event to send again.",
  }),
});
