/**
 * Scoring one company for one persona version (F-038): the persona's hard
 * rules first, and only when none rejects it, the model's 0 to 100 score
 * with a one-line reason through the model runner (task `research`,
 * CL-AI-01), against the persona's threshold (AC-F038-1, AC-F038-2). A
 * model that cannot answer (invalid twice, not configured, spend cap)
 * leaves the company unscored for a person; anything retryable is thrown.
 * The model is asked at temperature 0, and not at all when a score from the
 * same inputs is kept (`unchanged.ts`), so the same company and persona get
 * the same score (CR-178).
 */
import {
  FIT_REASON_MAX_CHARACTERS,
  FIT_SCORE_MAX,
  SITE_SIGNAL_BOOST_POINTS,
} from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import {
  checkFitRules,
  fitStatusOf,
  signalWords,
  type FitCompany,
  type FitTurnAwayRule,
} from "@ce/core/fit";
import type { ModelCall, ModelRunner } from "../models/index.ts";
import {
  FIT_SCORE_PROMPT_VERSION,
  FIT_SCORE_SYSTEM,
  scoreUserMessage,
  type ScoreCompany,
  type ScorePersona,
} from "./prompts/score-v2.ts";
import { fitAnswerSchema } from "./schema.ts";
import type { KeptScore } from "./unchanged.ts";

export type ScoreCall = Omit<ModelCall, "task" | "promptVersion">;

export interface ScoreInput {
  readonly persona: ScorePersona;
  readonly threshold: number;
  /** What the prompt shows of the company. */
  readonly company: ScoreCompany;
  /** What the hard rules read of it. */
  readonly facts: FitCompany;
  /** An earlier run's score from the same inputs, kept once the rules pass. */
  readonly kept?: KeptScore | null;
}

export type FitDecision =
  | {
      readonly status: "rejected";
      readonly source: "rules";
      readonly rule: FitTurnAwayRule;
      readonly reason: string;
    }
  /** From an agent's checked answers (CR-185). */
  | {
      readonly status: "accepted" | "rejected";
      readonly source: "answers";
      readonly score?: number;
      readonly rule?: FitTurnAwayRule;
      readonly reason: string;
    }
  | {
      readonly status: "accepted" | "rejected";
      readonly source: "model";
      readonly score: number;
      readonly reason: string;
      readonly model: string;
      readonly provider: string;
      readonly promptVersion: string;
    }
  | { readonly status: "unscored"; readonly source: "model"; readonly reason: string };

/**
 * The points the persona's boosted site signals add (CR-141):
 * SITE_SIGNAL_BOOST_POINTS for each one the company's pages showed, and the
 * note the reason gets ("+10 for Has a Google Ads tag.").
 */
export function signalBoost(
  boosted: readonly string[],
  seen: FitCompany["siteSignals"],
): { points: number; note: string } {
  const shown = boosted.filter((code) => seen?.present.includes(code) === true);
  const points = shown.length * SITE_SIGNAL_BOOST_POINTS;
  const labels = shown.map((code) => signalWords(code, true, seen)).join(", ");
  return { points, note: points === 0 ? "" : `+${String(points)} for ${labels}.` };
}

const MENTIONS_SIZE = /\b(staff|employees?|headcount|size)\b/i;

/** Says the size is not known when the persona asks for one and the model's reason does not (CR-178). */
function sizeNote({ persona, facts }: ScoreInput, reason: string): string {
  const asked = persona.employeesMin !== null || persona.employeesMax !== null;
  const known = facts.employees !== null || facts.teamSize !== null;
  return asked && !known && !MENTIONS_SIZE.test(reason) ? "Staff number not known." : "";
}

/** The model's reason with the notes after it; the reason is cut to make room for them. */
function reasonWith(reason: string, notes: readonly string[]): string {
  const added = notes
    .filter((note) => note !== "")
    .map((note) => ` ${note}`)
    .join("");
  return `${reason.slice(0, Math.max(0, FIT_REASON_MAX_CHARACTERS - added.length))}${added}`;
}

/** The start of the reason an unscored company keeps; the model error code follows. */
const UNSCORED = "The model could not score this company";

export async function scoreCompany(
  runner: ModelRunner,
  call: ScoreCall,
  input: ScoreInput,
): Promise<FitDecision> {
  const verdict = checkFitRules(
    {
      employeesMin: input.persona.employeesMin,
      employeesMax: input.persona.employeesMax,
      locations: input.persona.locations,
      disqualifiers: input.persona.disqualifiers,
      negatives: input.persona.negatives,
      ...(input.persona.siteSignals === undefined
        ? {}
        : { siteSignals: input.persona.siteSignals }),
    },
    input.facts,
  );
  if (!verdict.passed)
    return {
      status: "rejected",
      source: "rules",
      rule: verdict.rule,
      reason: verdict.reason.slice(0, FIT_REASON_MAX_CHARACTERS),
    };
  if (input.kept !== undefined && input.kept !== null)
    return {
      ...input.kept,
      status: fitStatusOf(input.kept.score, input.threshold),
      source: "model",
    };
  let answer;
  try {
    answer = await runner.structured(
      { ...call, task: "research", promptVersion: FIT_SCORE_PROMPT_VERSION },
      {
        messages: [
          { role: "system", content: FIT_SCORE_SYSTEM },
          { role: "user", content: scoreUserMessage(input.persona, input.company) },
        ],
        schemaName: "fit_score",
        schema: fitAnswerSchema,
        temperature: 0,
      },
    );
  } catch (error) {
    if (isAppError(error) && error.kind === "permanent")
      return { status: "unscored", source: "model", reason: `${UNSCORED} (${error.code}).` };
    throw error;
  }
  const boost = signalBoost(input.persona.siteSignals?.boosted ?? [], input.facts.siteSignals);
  const score = Math.min(FIT_SCORE_MAX, answer.value.score + boost.points);
  return {
    status: fitStatusOf(score, input.threshold),
    source: "model",
    score,
    reason: reasonWith(answer.value.reason, [sizeNote(input, answer.value.reason), boost.note]),
    model: answer.model,
    provider: answer.provider,
    promptVersion: FIT_SCORE_PROMPT_VERSION,
  };
}
