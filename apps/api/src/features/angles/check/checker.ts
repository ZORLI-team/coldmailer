/**
 * The angle checks (AC-F040-2, AC-F040-3), run by code on every answer:
 *
 * - every required AI slot of the template has text, and no other slot
 *   does; every required data slot has a value;
 * - every claim cites at least one source of its own kind (evidence for a
 *   claim about the prospect, an offer fact for one about the product);
 *   every label is in the context; every cited snippet appears word for
 *   word (whitespace folded) in the stored evidence or offer fact it names;
 * - every claim's words are in the first email; one that only repeats the
 *   use case or the pain, internal notes no prospect reads, is left out
 *   (CR-173);
 * - the opener, the bridge and the ask end as sentences do, and the ask
 *   asks a question (CR-173);
 * - every figure in the first email appears in the stored evidence or the
 *   offer facts (or the data values, or an attribute value, CR-128), so no
 *   number is invented;
 * - a follow-up written with it (CR-197) is held to the same, in at most
 *   FOLLOW_UP_MAX_WORDS words;
 * - the first email, as the prospect would read it, passes the workspace's
 *   first-email lint (FIRST_EMAIL_MAX_WORDS, FIRST_EMAIL_MAX_LINKS).
 *
 * The answer is an agent's output: it is only read, never run.
 */
import { FOLLOW_UP_MAX_WORDS } from "@ce/core/constants";
import { lintFirstEmail, renderTemplate, slotsOf, type RenderedText } from "@ce/core/templates";
import type { AngleClaim } from "@ce/db";
import { appearsIn, snippetOf } from "../../../workflows/research/extract/evidence.ts";
import { figuresOf, flat } from "../../drafting/check/text.ts";
import type { AngleAnswer } from "../answer.ts";
import type { AngleContext, LabelledText } from "../context.ts";
import type { AngleCheck } from "../events.ts";

export interface AngleCheckFailure {
  readonly check: AngleCheck;
  readonly detail: string;
}

export interface AngleReading {
  readonly failures: readonly AngleCheckFailure[];
  /** The first email as the prospect would read it, or null when a slot is empty. */
  readonly email: RenderedText | null;
  /** The text of each AI slot, by name. */
  readonly slots: Record<string, string>;
  /** The claims, numbered in order, with the stored ids behind their labels. */
  readonly claims: AngleClaim[];
}

function slotTexts(answer: AngleAnswer): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const slot of answer.slots) if (slot.text !== "") texts[slot.name] = slot.text;
  return texts;
}

function slotFailures(answer: AngleAnswer, context: AngleContext): AngleCheckFailure[] {
  const texts = slotTexts(answer);
  const slots = slotsOf(context.template.subject, context.template.body);
  const ai = new Set(slots.filter((slot) => slot.kind === "ai").map((slot) => slot.name));
  const failures: AngleCheckFailure[] = [];
  for (const name of context.template.followUps ?? []) {
    ai.add(name);
    if (texts[name] === undefined)
      failures.push({ check: "slot_missing", detail: `ai:${name} has no text` });
  }
  for (const slot of slots) {
    if (!slot.required) continue;
    if (slot.kind === "ai" && texts[slot.name] === undefined)
      failures.push({ check: "slot_missing", detail: `ai:${slot.name} has no text` });
    const value = context.data[slot.name];
    if (slot.kind === "data" && (value === null || value === undefined || value.trim() === ""))
      failures.push({ check: "data_missing", detail: `${slot.name} has no value` });
  }
  for (const name of Object.keys(texts))
    if (!ai.has(name))
      failures.push({ check: "slot_unknown", detail: `the template has no ai:${name}` });
  return failures;
}

/** The body's slots that must read as sentences; the ask must also ask something. */
const SENTENCE_SLOTS = ["opener", "bridge", "ask"] as const;
const SENTENCE_END = /[.?!]["'”’)]*$/;
/** A link after the last sentence is the lint's to judge, not this check's. */
const LAST_LINK = /\s+(?:https?:\/\/|www\.)\S+$/i;

function sentenceFailures(
  slots: Readonly<Record<string, string>>,
  followUps: readonly string[],
): AngleCheckFailure[] {
  return [...SENTENCE_SLOTS, ...followUps].flatMap((name): AngleCheckFailure[] => {
    const text = slots[name]?.trim().replace(LAST_LINK, "");
    if (text === undefined) return [];
    if (!SENTENCE_END.test(text))
      return [
        {
          check: "sentence_incomplete",
          detail: `The ${name} does not end with a full stop, a question mark or an exclamation mark.`,
        },
      ];
    return name === "ask" && !text.includes("?")
      ? [{ check: "sentence_incomplete", detail: "The ask is not a question." }]
      : [];
  });
}

/** True for a claim that only repeats the use case or the pain and is not in the email. */
function isInternalNote(claim: string, answer: AngleAnswer, emailText: string): boolean {
  const text = flat(claim);
  if (flat(emailText).includes(text)) return false;
  return [answer.use_case, answer.pain].some((note) => flat(note).includes(text));
}

function claimFailures(
  answer: AngleAnswer,
  context: AngleContext,
  emailText: string,
): { failures: AngleCheckFailure[]; claims: AngleClaim[] } {
  const evidence = new Map(context.evidence.map((item) => [item.label, item]));
  const facts = new Map((context.offer?.facts ?? []).map((fact) => [fact.label, fact]));
  const failures: AngleCheckFailure[] = [];
  const stated = answer.claims.filter((claim) => !isInternalNote(claim.text, answer, emailText));
  const claims = stated.map((claim, at): AngleClaim => {
    const number = `claim ${String(at + 1)}`;
    const own = claim.about === "prospect" ? evidence : facts;
    if (!claim.sources.some((source) => own.has(source.label)))
      failures.push({
        check: "claim_uncited",
        detail: `${number} cites no ${claim.about === "prospect" ? "evidence" : "offer fact"}`,
      });
    const sources = claim.sources.map((source) => {
      const item: LabelledText | undefined = evidence.get(source.label) ?? facts.get(source.label);
      const quote = snippetOf(source.quote);
      if (item === undefined)
        failures.push({ check: "unknown_source", detail: `${number} cites ${source.label}` });
      else if (!appearsIn(quote, item.text))
        failures.push({
          check: "quote_not_found",
          detail: `${number}: the words quoted are not in ${source.label}`,
        });
      return { label: source.label, id: item?.id ?? "", quote };
    });
    if (!flat(emailText).includes(flat(claim.text)))
      failures.push({ check: "claim_not_in_email", detail: `${number} is not in the email` });
    return { text: claim.text, about: claim.about, sources };
  });
  return { failures, claims };
}

/** The figures of the text that are in none of the sources: invented ones. */
export function unsupportedFigures(
  context: Pick<AngleContext, "evidence" | "offer" | "data" | "attributes">,
  emailText: string,
): string[] {
  const corpus = [
    ...context.evidence.map((item) => item.text),
    // The day, month and year a fact is from (CR-189).
    ...context.evidence.map((item) => (item.happenedOn ?? "").replaceAll("-", " ")),
    ...(context.offer?.facts ?? []).map((fact) => fact.text),
    context.offer?.aim?.ask ?? "",
    ...Object.values(context.data).filter((value) => typeof value === "string"),
    // The workspace recorded these (CR-128); a figure in one is not invented.
    ...[
      ...(context.attributes?.company ?? []),
      ...(context.attributes?.contact ?? []),
      ...(context.attributes?.sender ?? []),
    ].map((item) => item.value),
  ];
  const known = new Set(corpus.flatMap((text) => figuresOf(text)));
  return [...new Set(figuresOf(emailText))].filter((figure) => !known.has(figure));
}

function figureFailures(context: AngleContext, emailText: string): AngleCheckFailure[] {
  return unsupportedFigures(context, emailText).map((figure) => ({
    check: "unsupported_figure",
    detail: `${figure} is in no stored source`,
  }));
}

/** The texts of the follow-ups, by slot. */
const followUpsOf = (
  { template }: Pick<AngleContext, "template">,
  slots: Readonly<Record<string, string>>,
) =>
  (template.followUps ?? []).flatMap((name) => {
    const text = slots[name];
    return text === undefined ? [] : [{ name, text }];
  });

/** A follow-up's limits: its own words, and the first email's links. */
export function followUpLint(text: string, { maxLinks }: Pick<AngleContext["lint"], "maxLinks">) {
  return lintFirstEmail(text, { maxWords: FOLLOW_UP_MAX_WORDS, maxLinks }).issues;
}

function followUpFailures(
  context: AngleContext,
  slots: Readonly<Record<string, string>>,
): AngleCheckFailure[] {
  return followUpsOf(context, slots).flatMap(({ name, text }) =>
    followUpLint(text, context.lint).map((issue) => ({
      check: issue.code,
      detail: `${name}: ${String(issue.found)} of at most ${String(issue.limit)}`,
    })),
  );
}

function lintFailures(context: AngleContext, email: RenderedText): AngleCheckFailure[] {
  return lintFirstEmail(email.text, context.lint).issues.map((issue) => ({
    check: issue.code === "too_many_words" ? "too_many_words" : "too_many_links",
    detail: `${String(issue.found)} of at most ${String(issue.limit)}`,
  }));
}

function unique(failures: readonly AngleCheckFailure[]): AngleCheckFailure[] {
  const seen = new Set<string>();
  return failures.filter((failure) => {
    const key = `${failure.check}:${failure.detail}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Reads an answer against its context: the email it makes and every check it fails. */
export function checkAngle(answer: AngleAnswer, context: AngleContext): AngleReading {
  const slots = slotTexts(answer);
  const empty = slotFailures(answer, context);
  const email = empty.some((failure) => failure.check !== "slot_unknown")
    ? null
    : renderTemplate(context.template, { data: context.data, ai: slots });
  const emailText =
    email === null
      ? Object.values(slots).join("\n")
      : [email.subject, email.text, ...followUpsOf(context, slots).map(({ text }) => text)].join(
          "\n",
        );
  const cited = claimFailures(answer, context, emailText);
  return {
    failures: unique([
      ...empty,
      ...sentenceFailures(slots, context.template.followUps ?? []),
      ...cited.failures,
      ...figureFailures(context, emailText),
      ...(email === null ? [] : lintFailures(context, email)),
      ...followUpFailures(context, slots),
    ]),
    email,
    slots,
    claims: cited.claims,
  };
}

/** The distinct checks of a reading's failures, in the order found. */
export function failedChecks(failures: readonly AngleCheckFailure[]): AngleCheck[] {
  return [...new Set(failures.map((failure) => failure.check))];
}
