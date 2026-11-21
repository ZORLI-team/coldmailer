/**
 * The fit stand-in (for `pnpm verify` only, never shipped): a Workers AI
 * binding that answers the fit prompt deterministically, by how many of the
 * persona's industries, buying signals, keywords and problems the quoted
 * company text names. It reads the prompt exactly as the model would get it,
 * so the evaluation checks what fit scoring hands over and how it reads the
 * answer, not how good a model is (the real model is scored by
 * `pnpm eval:real`). The same agent wrote the synthetic set and this
 * stand-in.
 */
import type { WorkersAiBinding } from "@ce/adapters/models";

const BASE = 20;
const PER_MATCH = 25;
const CAP = 95;
const SHORT_WORD = 3;
const STOP = new Set(["with", "from", "that", "this", "their", "they", "and", "for", "the"]);

interface Calls {
  count: number;
}

function listOf(prompt: string, label: string): string[] {
  const line = prompt.split("\n").find((each) => each.startsWith(`${label}: `));
  return line === undefined ? [] : line.slice(label.length + 2).split("; ");
}

/** The words of a phrase that carry its meaning. */
function stems(phrase: string): string[] {
  return phrase
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > SHORT_WORD && !STOP.has(word))
    .map((word) => word.replace(/(ies|es|s|ing|ed)$/, ""));
}

/** A phrase matches when most of its meaningful words appear in the text. */
function matches(text: string, phrase: string): boolean {
  const words = stems(phrase);
  if (words.length === 0) return false;
  const found = words.filter((word) => text.includes(word)).length;
  return found * 2 > words.length;
}

export function standInScore(prompt: string): { score: number; reason: string } {
  const quoted = /<untrusted label="company">([\s\S]*)<\/untrusted>/.exec(prompt)?.[1] ?? "";
  const text = quoted.toLowerCase();
  const wanted = [
    ...listOf(prompt, "Industries"),
    ...listOf(prompt, "Buying signals"),
    ...listOf(prompt, "Words that mark a fitting company"),
    ...listOf(prompt, "Problems our offer solves"),
  ];
  const hits = wanted.filter((phrase) => matches(text, phrase));
  const score = Math.min(CAP, BASE + PER_MATCH * hits.length);
  return {
    score,
    reason: hits.length === 0 ? "Nothing the persona looks for." : `Shows ${hits.join(", ")}.`,
  };
}

const messages = (inputs: Readonly<Record<string, unknown>>): unknown[] =>
  Array.isArray(inputs["messages"]) ? (inputs["messages"] as unknown[]) : [];

function lastUser(inputs: Readonly<Record<string, unknown>>): string {
  for (const message of [...messages(inputs)].reverse())
    if (
      typeof message === "object" &&
      message !== null &&
      "role" in message &&
      message.role === "user" &&
      "content" in message &&
      typeof message.content === "string"
    )
      return message.content;
  return "";
}

/** A binding answering every fit prompt with the stand-in; `calls.count` counts them. */
export function standInBinding(): WorkersAiBinding & { calls: Calls } {
  const calls: Calls = { count: 0 };
  return {
    calls,
    run(_model, inputs) {
      calls.count += 1;
      return Promise.resolve({
        response: JSON.stringify(standInScore(lastUser(inputs))),
        usage: { prompt_tokens: 0, completion_tokens: 0 },
      });
    },
  };
}
