/**
 * Wins (CR-255): what came of outreach for any goal, such as "agreed to
 * partner" or "the link is live". A person or their agent records one under
 * `/v1/wins`, agents look whether the others have come true, and results
 * count them.
 */
export { WIN_ERRORS } from "./errors.ts";
export { winRoutes } from "./http/index.ts";
