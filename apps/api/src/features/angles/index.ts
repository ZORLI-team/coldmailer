/**
 * The angle writer and evidence check (F-040): for each contact of a
 * company that fit scoring accepted, the use case, the pain hypothesis and
 * the text of the first email's AI slots, written by the model as validated
 * JSON with every claim numbered and pointing to the stored snippet it
 * rests on (AC-F040-1). Code checks every cited snippet word for word
 * against the stored evidence or offer fact, every figure, and the
 * first-email lint; a failed answer is written once more, then flagged for
 * a person (AC-F040-2, AC-F040-3). Rows are in `angles`; each emits
 * `angle.drafted`. For the features that follow:
 *
 * - research runs `writeAnglesInRun` as its `write angles` step;
 * - the review queue (T-052) reads a run's angles with `runAngles` and
 *   shows the email, the use case, the pain and the numbered claims;
 * - campaigns (T-053) can write an angle for their sequence's first step
 *   with `writeAngle` and enrol with the slot texts as the `ai` values;
 * - reply drafts read the angle layer through `angleSource`.
 */
export {
  checkAngle,
  failedChecks,
  unsupportedFigures,
  type AngleCheckFailure,
  type AngleReading,
} from "./check/checker.ts";
export type { AngleContext, AngleEvidence, LabelledText } from "./context.ts";
export {
  ANGLE_CHECKS,
  ANGLE_FLAG_REASONS,
  angleDrafted,
  type AngleCheck,
  type AngleFlagReason,
} from "./events.ts";
export { offerContext, type OfferForAngle } from "./offer.ts";
export { ANGLE_PROMPT_VERSION, ANGLE_RULES, angleUserMessage } from "./prompts/angle-v6.ts";
export { anglePlanFor, type AnglePlan, type AngleRun, type RunFindings } from "./plan.ts";
export {
  angleWriterFor,
  writeAnglesInRun,
  type AngleSummary,
  type PersonWriter,
} from "./research-step.ts";
export { saveAngle } from "./save.ts";
export { angleAnswerSchema, type AngleAnswer } from "./schema.ts";
export { angleSource } from "./source.ts";
export {
  angleFor,
  latestReadyAngle,
  outcomeOf,
  replaceAngleQuery,
  runAngles,
  type AngleOutcome,
  type AngleRow,
} from "./store.ts";
export { DEFAULT_FIRST_EMAIL, dataValuesOf, firstNameOf } from "./template.ts";
export { writeAngle, type AngleCall, type AngleWriting } from "./write.ts";
