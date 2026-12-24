/**
 * An answer an agent wrote as a task (CR-185): the text, and the facts it
 * states with their labels. It gets every check a model's draft gets that
 * does not need what only the model lists (its questions, its language and
 * its next step), against the context the agent was given.
 */
import { checkDraft, type CheckFailure } from "./check/checker.ts";
import type { DraftingContext } from "./context/layers.ts";
import type { DraftCheck } from "./events.ts";
import type { Generation } from "./generate.ts";
import type { DraftAnswer } from "./schema.ts";

export interface AgentReply {
  readonly body: string;
  readonly facts: readonly { readonly fact: string; readonly labels: readonly string[] }[];
}

const MODEL_ONLY: readonly DraftCheck[] = ["question_unanswered", "wrong_language", "no_next_step"];

/** Labels of what we may say about the product: offer facts. */
const OFFER_LABEL = /^F\d/;

function draftAnswerOf({ body, facts }: AgentReply): DraftAnswer {
  return {
    body,
    language: null,
    next_step: "",
    questions: [],
    claims: facts.map(({ fact, labels }) => ({
      text: fact,
      about: labels.some((label) => OFFER_LABEL.test(label)) ? "product" : "prospect",
      sources: [...labels],
    })),
    unanswerable: [],
  };
}

export function agentReplyFailures(reply: AgentReply, context: DraftingContext): CheckFailure[] {
  return checkDraft(draftAnswerOf(reply), context).filter(
    ({ check }) => !MODEL_ONLY.includes(check),
  );
}

/** The answer as one finished run, for `writeRun`; `writer` is who wrote it. */
export function writtenOnce(
  reply: AgentReply,
  failures: readonly CheckFailure[],
  writer: string,
): Generation {
  const answer = draftAnswerOf(reply);
  return {
    attempts: [{ attempt: 1, answer, failures, provider: writer, model: writer }],
    failure: null,
  };
}
