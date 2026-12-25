/**
 * An answer an agent wrote as a task (CR-185): the text, and the facts it
 * states with their labels, as the checker reads them against the context
 * the agent was given.
 */
import type { DraftAnswer } from "./answer.ts";
import { checkDraft, type CheckFailure } from "./check/checker.ts";
import type { DraftingContext } from "./context/layers.ts";

export interface AgentReply {
  readonly body: string;
  readonly facts: readonly { readonly fact: string; readonly labels: readonly string[] }[];
}

/** Labels of what we may say about the product: offer facts. */
const OFFER_LABEL = /^F\d/;

export function draftAnswerOf({ body, facts }: AgentReply): DraftAnswer {
  return {
    body,
    claims: facts.map(({ fact, labels }) => ({
      text: fact,
      about: labels.some((label) => OFFER_LABEL.test(label)) ? "product" : "prospect",
      sources: [...labels],
    })),
  };
}

export function agentReplyFailures(reply: AgentReply, context: DraftingContext): CheckFailure[] {
  return checkDraft(draftAnswerOf(reply), context);
}
