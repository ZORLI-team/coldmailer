/**
 * The event explorer API (F-006): `/v1/events` and `/v1/dead-letters`,
 * registered in `src/http/routes/index.ts`. Every route is scoped to the
 * caller's workspace (`caller.ts`).
 */
import type { ApiRoute } from "../../registry.ts";
import { getEventRoute } from "./get-event.ts";
import { listDeadLettersRoute } from "./list-dead-letters.ts";
import { listEventsRoute } from "./list-events.ts";
import { replayDeadLetterRoute } from "./replay-dead-letter.ts";

export { setCallerResolver, type Caller, type CallerResolver } from "./caller.ts";
export { EVENT_EXPLORER_ERRORS } from "./errors.ts";
export { EVENTS_READ } from "./list-events.ts";
export { DEAD_LETTERS_REPLAY } from "./replay-dead-letter.ts";

export const eventRoutes: readonly ApiRoute[] = [listEventsRoute, getEventRoute];
export const deadLetterRoutes: readonly ApiRoute[] = [listDeadLettersRoute, replayDeadLetterRoute];
