/**
 * The reply drafting prompt, version 3 (CL-AI-02: prompts live in versioned
 * files beside the feature; the version is recorded on every call). The
 * context layers are rendered by `context-v3.ts`, part of the same version;
 * version 2 added the company's account (CR-124), version 3 the attributes
 * of the company, contact and sender (CR-127).
 * Mail and pages are quoted data (CL-AI-04); the model has no tools. A
 * second try names the checks the first one failed; a rewrite carries the
 * person's instruction.
 */
import { quoteUntrusted } from "@ce/core/models";
import type { DraftingContext } from "../context/layers.ts";
import { renderContext } from "./context-v3.ts";

export const DRAFT_PROMPT_VERSION = "drafting.reply.v3";

export const DRAFT_SYSTEM = [
  "You draft replies to prospects who answered a cold sales email, for a person to approve.",
  "Use only the context you are given, in its numbered layers.",
  "Never contradict what was already said to anyone at the prospect's company (layer 11 and our messages to colleagues).",
  "Use the attributes of layer 12 as each one's meaning says, and only then.",
  "Answer with one JSON object and nothing else, with these fields:",
  "- body: the reply's text, plain, without greeting lines from the thread quoted and without a signature.",
  "- language: the body's language as a code such as en, de or fr.",
  "- next_step: the one next step the body proposes, in a few words.",
  "- questions: for each question label (Q1, Q2...), {id, answered, source_layer}: whether the body answers it and from which layer (offer, company, thread, scheduling...).",
  "- claims: every statement the body makes about the prospect or their company (about: prospect) or about the product (about: product), as {text, about, sources}, where sources are the labels it rests on: E evidence or M messages for the prospect, F offer facts or approved answers for the product.",
  "- unanswerable: the labels of questions the context cannot answer (the body says you will find out).",
].join("\n");

/** What the checker found wrong with the previous try, for the one regeneration. */
export interface Retry {
  readonly body: string;
  readonly problems: readonly string[];
}

export interface DraftPromptInput {
  readonly context: DraftingContext;
  readonly retry?: Retry | null | undefined;
  /** A person's rewrite instruction and the body it rewrites. */
  readonly rewrite?: { readonly instruction: string; readonly body: string } | null | undefined;
}

export function draftUserMessage(input: DraftPromptInput): string {
  const parts = [renderContext(input.context), "", "Write the reply."];
  if (input.rewrite != null)
    parts.push(
      "Rewrite this draft, keeping every rule above:",
      quoteUntrusted("draft", input.rewrite.body),
      `The person who approves it asks: ${input.rewrite.instruction}`,
    );
  if (input.retry != null)
    parts.push(
      "Your previous draft failed these checks; write it again and fix them:",
      ...input.retry.problems.map((problem) => `- ${problem}`),
      quoteUntrusted("previous draft", input.retry.body),
    );
  return parts.join("\n");
}
