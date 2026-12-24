/**
 * `@ce/core/fit` (F-038): the persona's hard rules, run before any model
 * call, the places a region rule can be sure of, the threshold decision and
 * the `company.scored` event.
 */
export { fitFromAnswers, unknownMustHaves } from "./answers.ts";
export type { AnswersVerdict } from "./answers.ts";
export { fitStatusOf, FIT_SOURCES, FIT_STATUSES, isFitScore } from "./decide.ts";
export type { FitSource, FitStatus } from "./decide.ts";
export { FIT_EVENTS } from "./events.ts";
export { countriesOf, countriesOfAll } from "./regions.ts";
export {
  checkFitRules,
  FIT_RULES,
  FIT_TURN_AWAY_RULES,
  mentions,
  signalWords,
  staffRangeOf,
} from "./rules.ts";
export type {
  FitCompany,
  FitPersona,
  FitRule,
  FitSiteSignals,
  FitTurnAwayRule,
  RuleVerdict,
} from "./rules.ts";
