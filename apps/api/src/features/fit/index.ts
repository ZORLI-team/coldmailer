/**
 * Fit scoring (F-038): the persona's hard rules first, then the model's 0
 * to 100 score with a one-line reason against the persona's threshold, as a
 * step of each research run; the rejected list, and moving a company back.
 *
 * For the features that follow: `scoreFit` is the research step's work;
 * `fitOf` reads a company's fit; `fitRoutes` is `/v1/fit`.
 */
export { FIT_ERRORS } from "./errors.ts";
export { fitRoutes } from "./http/index.ts";
export { moveBack, type MoveBackInput } from "./move-back.ts";
export { scoreFit, type ResearchFound } from "./research-step.ts";
export { scoreCompany, type FitDecision, type ScoreInput } from "./score.ts";
export { fitOf, rejectedPage, type FitRow } from "./store.ts";
