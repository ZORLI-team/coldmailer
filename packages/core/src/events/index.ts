/**
 * `@ce/core/events`: the event envelope, `defineEvent` and the catalog
 * (F-005). Importing this module registers every event in `catalog.ts`.
 */
export { EVENT_CATALOG } from "./catalog.ts";
export {
  CONTENT_FIELD_NAMES,
  defineEvent,
  findEvent,
  getEvent,
  isRegistered,
  latestEventVersion,
  listEvents,
  type EventDefinition,
  type EventOptions,
  type PayloadSchema,
} from "./define.ts";
export {
  EVENT_TOPICS,
  EVENT_TYPE_PATTERN,
  eventEnvelopeSchema,
  type EventEnvelope,
  type EventInput,
  type EventTopic,
} from "./envelope.ts";
export { COMPLAINT_FEEDBACK_TYPES } from "./inbound-catalog.ts";
export { EMAIL_GROUP_STATUSES } from "./review-catalog.ts";
export { EVENT_ERRORS } from "./errors.ts";
export {
  causedBy,
  createEvent,
  parseEvent,
  validateEvent,
  type CreateEventInput,
  type CreateEventOptions,
  type EventOf,
  type ParseEventOptions,
} from "./validate.ts";
