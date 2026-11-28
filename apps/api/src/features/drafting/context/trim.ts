/**
 * Fitting the context into DRAFT_CONTEXT_MAX_CHARACTERS (AC-F029-1;
 * docs/REFERENCE.md, Drafting context): when the rendered layers are too
 * long, trims run from the bottom of the layer list up, only where the table
 * allows one, and stop as soon as the context fits:
 *
 * 1. memory (layer 9) is dropped first;
 * 2. the thread (layer 7) keeps its last THREAD_FULL_MESSAGES messages in
 *    full and sends older ones as one-line summaries, and the colleague
 *    threads lose the text we last sent them (CR-124);
 * 3. the company (layer 5) keeps its top EVIDENCE_TOP_K evidence;
 * 4. the offer (layer 3) keeps only the approved answers that match the
 *    prospect's questions.
 *
 * Rules, voice, angle, contact, triage, scheduling, the account (what
 * was already said at the company, CR-124) and the attributes (CR-127,
 * at most DRAFT_ATTRIBUTES_MAX) are never trimmed.
 */
import {
  DRAFT_CONTEXT_MAX_CHARACTERS,
  EVIDENCE_TOP_K,
  THREAD_FULL_MESSAGES,
} from "@ce/core/constants";
import { renderContext } from "../prompts/context-v3.ts";
import { TRIM_STEPS, type DraftingContext, type TrimStep } from "./layers.ts";

function wordsOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      // Words of four letters or more: "what", "cost", not "how" or "the".
      .filter((word) => /^.{4,}$/u.test(word)),
  );
}

/** Whether an approved answer's question shares a word with one of the prospect's questions. */
export function answersQuestion(question: string, asked: readonly string[]): boolean {
  const words = wordsOf(question);
  return asked.some((each) => [...wordsOf(each)].some((word) => words.has(word)));
}

function trimmed(context: DraftingContext, step: TrimStep): DraftingContext | null {
  switch (step) {
    case "memory":
      return context.memory === null || context.memory.items.length === 0
        ? null
        : { ...context, memory: null };
    case "thread": {
      const keep = context.thread.messages.length - THREAD_FULL_MESSAGES;
      const sent = context.thread.colleagues.some((each) => each.lastSent !== null);
      if (keep <= 0 && !sent) return null;
      const messages = context.thread.messages.map((entry, at) =>
        at < keep ? { ...entry, summarised: true } : entry,
      );
      const colleagues = context.thread.colleagues.map((each) => ({ ...each, lastSent: null }));
      return { ...context, thread: { ...context.thread, messages, colleagues } };
    }
    case "company": {
      const company = context.company;
      if (company === null || company.evidence.length <= EVIDENCE_TOP_K) return null;
      return {
        ...context,
        company: { ...company, evidence: company.evidence.slice(0, EVIDENCE_TOP_K) },
      };
    }
    case "offer": {
      const offer = context.offer;
      if (offer === null) return null;
      const asked = context.triage.questions.map((question) => question.text);
      const facts = offer.facts.filter(
        (fact) => fact.kind !== "answer" || answersQuestion(fact.question ?? fact.text, asked),
      );
      return facts.length === offer.facts.length
        ? null
        : { ...context, offer: { ...offer, facts } };
    }
  }
}

/** The context, trimmed in the documented order until it renders within `budget` characters. */
export function fitContext(
  context: DraftingContext,
  budget: number = DRAFT_CONTEXT_MAX_CHARACTERS,
): DraftingContext {
  let current: DraftingContext = { ...context, trims: [] };
  for (const step of TRIM_STEPS) {
    if (renderContext(current).length <= budget) break;
    const next = trimmed(current, step);
    if (next !== null) current = { ...next, trims: [...current.trims, step] };
  }
  return current;
}
