/**
 * The code checks every draft passes before anyone sees it (AC-F029-2;
 * docs/REFERENCE.md, Drafting context): every claim about the prospect
 * cites stored evidence or their own message, every product claim an offer
 * fact or approved answer, and no cited label is unknown; no figure the
 * context does not give; no price unless the offer's pricing is published;
 * only the booking link and the product site as links; every question
 * answered or listed; the length of the intent's reply; the prospect's
 * language; no signature in the body (`send` adds it); one next step; and
 * no price, discount or term that contradicts what was already said to
 * someone at the company (CR-124, `commitments.ts`), nor a price in a
 * currency to be checked (CR-128).
 */
import { inCheckOrder, type DraftCheck } from "../events.ts";
import type { DraftingContext } from "../context/layers.ts";
import type { DraftAnswer } from "../schema.ts";
import { commitmentFailures } from "./commitments.ts";
import {
  baseLanguage,
  figuresOf,
  flat,
  linkAllowed,
  linksOf,
  namesPrice,
  priceFiguresOf,
  wordCount,
} from "./text.ts";

export interface CheckFailure {
  readonly check: DraftCheck;
  /** What failed, for the regeneration prompt: a label, a figure or a link. Never logged. */
  readonly detail: string;
}

/** The labels a claim may cite, by what they prove. */
function labelsOf(context: DraftingContext) {
  const results = context.results?.map((item) => item.label) ?? [];
  const evidence = new Set([
    ...(context.company?.evidence.map((item) => item.label) ?? []),
    ...results,
  ]);
  const theirs = new Set(
    context.thread.messages.filter((entry) => entry.from === "them").map((entry) => entry.label),
  );
  const messages = new Set(context.thread.messages.map((entry) => entry.label));
  const facts = new Set([...(context.offer?.facts.map((fact) => fact.label) ?? []), ...results]);
  return { evidence, theirs, messages, facts };
}

/**
 * Every text the model was given, for the figures a draft may name. With
 * `ours`, only what we know (the prospect's own words left out), for the
 * figures of a price: a prospect writing "$5" never makes a $5 price
 * supported (CR-139).
 */
export function contextCorpus(context: DraftingContext, ours = false): string {
  const {
    voice,
    offer,
    angle,
    company,
    contact,
    thread,
    triage,
    memory,
    scheduling,
    account,
    attributes,
  } = context;
  return [
    voice.signature ?? "",
    ...(offer?.facts.flatMap((fact) => [fact.text, fact.question ?? ""]) ?? []),
    angle === null ? "" : `${angle.useCase} ${angle.pain}`,
    company?.brief ?? "",
    ...(company?.evidence.map((item) => item.quote) ?? []),
    contact.title ?? "",
    ...contact.outcomes,
    ours ? "" : thread.subject,
    // Not the messages' times: they would let any day or month number through.
    ...thread.messages
      .filter((entry) => !ours || entry.from === "us")
      .map((entry) => (entry.summarised ? entry.summary : entry.text)),
    ...(ours
      ? []
      : thread.colleagues.map(
          (each) => `${each.subject} ${each.summary} ${each.with ?? ""} ${each.lastSent ?? ""}`,
        )),
    ours ? "" : (triage.summary ?? ""),
    ...(ours ? [] : triage.questions.map((question) => question.text)),
    ...(ours ? [] : triage.proposedTimes),
    ...(memory?.items.map((item) => item.text) ?? []),
    scheduling.bookingLink ?? "",
    ...(account?.commitments.map((item) => `${item.text} ${item.to ?? ""}`) ?? []),
    ...(account?.notes ?? []),
    ...(account?.relationships ?? []),
    ...(context.results?.map((item) => item.text) ?? []),
    // The workspace recorded these (CR-128); a figure in one is not invented.
    ...[
      ...(attributes?.company ?? []),
      ...(attributes?.contact ?? []),
      ...(attributes?.sender ?? []),
    ].map((item) => item.value),
  ].join("\n");
}

function claimFailures(answer: DraftAnswer, context: DraftingContext): CheckFailure[] {
  const labels = labelsOf(context);
  const known = (label: string) =>
    labels.evidence.has(label) || labels.messages.has(label) || labels.facts.has(label);
  const failures: CheckFailure[] = [];
  for (const claim of answer.claims) {
    for (const label of claim.sources.filter((each) => !known(each)))
      failures.push({ check: "unknown_source", detail: label });
    const proves =
      claim.about === "prospect"
        ? claim.sources.some((label) => labels.evidence.has(label) || labels.theirs.has(label))
        : claim.sources.some((label) => labels.facts.has(label));
    if (!proves)
      failures.push({
        check: claim.about === "prospect" ? "prospect_claim_uncited" : "product_claim_unmatched",
        detail: claim.text,
      });
  }
  return failures;
}

function textFailures(answer: DraftAnswer, context: DraftingContext): CheckFailure[] {
  const failures: CheckFailure[] = [];
  const given = new Set(figuresOf(contextCorpus(context)));
  for (const figure of new Set(figuresOf(answer.body)))
    if (!given.has(figure)) failures.push({ check: "unsupported_figure", detail: figure });
  const ours = new Set(figuresOf(contextCorpus(context, true)));
  for (const figure of new Set(priceFiguresOf(answer.body)))
    if (given.has(figure) && !ours.has(figure))
      failures.push({ check: "unsupported_figure", detail: figure });
  if (context.offer?.pricingPublished !== true && namesPrice(answer.body))
    failures.push({ check: "price_not_published", detail: "price" });
  const allowed = {
    bookingLink: context.scheduling.bookingLink,
    productUrl: context.offer?.productUrl ?? null,
    made: context.results?.flatMap((item) => linksOf(item.text)) ?? [],
  };
  for (const link of linksOf(answer.body))
    if (!linkAllowed(link, allowed)) failures.push({ check: "link_not_allowed", detail: link });
  return failures;
}

function questionFailures(answer: DraftAnswer, context: DraftingContext): CheckFailure[] {
  const listed = (label: string) =>
    answer.unanswerable.some((entry) => new RegExp(`^${label}(?!\\d)`).test(entry.trim()));
  return context.triage.questions
    .filter(
      (question) =>
        !answer.questions.some((each) => each.id === question.label && each.answered) &&
        !listed(question.label),
    )
    .map((question) => ({ check: "question_unanswered", detail: question.label }));
}

function formFailures(answer: DraftAnswer, context: DraftingContext): CheckFailure[] {
  const { rules, voice } = context;
  const failures: CheckFailure[] = [];
  const words = wordCount(answer.body);
  if (words > rules.maxWords)
    failures.push({
      check: "too_long",
      detail: `${String(words)} of ${String(rules.maxWords)} words`,
    });
  if (
    rules.language !== null &&
    (answer.language === null || baseLanguage(answer.language) !== baseLanguage(rules.language))
  )
    failures.push({ check: "wrong_language", detail: rules.language });
  if (voice.signature !== null) {
    const firstLine = voice.signature.split("\n").find((line) => line.trim() !== "") ?? "";
    const lastLine =
      answer.body
        .split("\n")
        .filter((line) => line.trim() !== "")
        .at(-1) ?? "";
    if (flat(answer.body).includes(flat(voice.signature)) || flat(lastLine) === flat(firstLine))
      failures.push({ check: "signature_in_body", detail: "signature" });
  }
  if (/^--\s*$/m.test(answer.body))
    failures.push({ check: "signature_in_body", detail: "signature delimiter" });
  if (rules.mode === "full" && answer.next_step === "")
    failures.push({ check: "no_next_step", detail: "next step" });
  return failures;
}

/** Every check the answer fails against its context; empty when it passes. */
export function checkDraft(answer: DraftAnswer, context: DraftingContext): CheckFailure[] {
  return [
    ...claimFailures(answer, context),
    ...textFailures(answer, context),
    ...commitmentFailures(answer.body, context.account, context.attributes),
    ...questionFailures(answer, context),
    ...formFailures(answer, context),
  ];
}

/** Checks that read what the model listed beside its text, which written text does not have. */
const LISTED_ONLY: readonly DraftCheck[] = ["no_next_step", "wrong_language"];

/**
 * The checks a reply written outside the model (by a person's agent) is held
 * to: figures, prices, links, earlier commitments, length and signature.
 * Claims, questions, language and next step need what the model lists with
 * its text, so they are left out.
 */
export function writtenTextFailures(body: string, context: DraftingContext): CheckFailure[] {
  const answer: DraftAnswer = {
    body,
    language: context.rules.language,
    next_step: "",
    questions: [],
    claims: [],
    unanswerable: [],
  };
  return [
    ...textFailures(answer, context),
    ...commitmentFailures(body, context.account, context.attributes),
    ...formFailures(answer, context).filter((failure) => !LISTED_ONLY.includes(failure.check)),
  ];
}

/** The distinct checks that failed, in the catalog's order. */
export function failedChecks(failures: readonly CheckFailure[]): DraftCheck[] {
  return inCheckOrder(failures.map((failure) => failure.check));
}
