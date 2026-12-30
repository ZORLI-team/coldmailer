/**
 * Goals (CR-255): what outreach is for, as data a workspace or its agent
 * changes under `/v1/goals`. An offer names one by its key; research, first
 * emails, replies and results follow what it says of itself.
 */
export { GOAL_ERRORS } from "./errors.ts";
export { goalRoutes } from "./http/index.ts";
export { goalSchema } from "./http/schemas.ts";
export { assertUsable, findGoal, goalNamed, goalsOf, type WorkspaceGoal } from "./store.ts";
