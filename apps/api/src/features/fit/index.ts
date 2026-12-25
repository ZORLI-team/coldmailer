/**
 * Fit scoring (F-038): the persona's hard rules first, then the checked
 * answers of an agent's research (CR-185), as a step of each research run;
 * the rejected list, and moving a company back.
 *
 * For the features that follow: `scoreFit` is the research step's work;
 * `fitOf` reads a company's fit; `fitRoutes` is `/v1/fit`.
 */
export { FIT_ERRORS } from "./errors.ts";
export { fitRoutes } from "./http/index.ts";
export { moveBack, type MoveBackInput } from "./move-back.ts";
export { scoreFit, type ResearchFound } from "./research-step.ts";
export type { FitDecision } from "./score.ts";
export { fitOf, rejectedPage, type FitRow } from "./store.ts";
