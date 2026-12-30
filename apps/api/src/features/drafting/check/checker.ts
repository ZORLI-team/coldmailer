/**
 * The code checks every draft passes before anyone sees it (AC-F029-2;
 * docs/REFERENCE.md, Drafting context): every claim about the prospect
 * cites stored evidence or their own message, every product claim an offer
 * fact or approved answer, and no cited label is unknown; no figure the
 * context does not give; no price unless the offer's pricing is published or
 * it is part of what they get in return (CR-254);
 * only the booking link and the product site as links; the length of the
 * intent's reply; no signature in the body (`send` adds it); none of the workspace's banned
 * phrases (CR-221); and no price, discount or term that contradicts what was already said to
 * someone at the company (CR-124, `commitments.ts`), nor a price in a
 * currency to be checked (CR-128).
 */
import { saysPhrase } from "@ce/core/tasks";
import type { DraftAnswer } from "../answer.ts";
import { inCheckOrder, type DraftCheck } from "../events.ts";
import type { DraftingContext } from "../context/layers.ts";
import { commitmentFailures } from "./commitments.ts";
import {
  figuresOf,
  flat,
  linkAllowed,
  linksOf,
  namesOtherPrice,
  priceFiguresOf,
  wordCount,
} from "./text.ts";

export interface CheckFailure {
  readonly check: DraftCheck;
  /** What failed, for whoever writes it again: a label, a figure or a link. Never logged. */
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
 * Every text the writer was given, for the figures a draft may name. With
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
    offer?.aim?.ask ?? "",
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
  const inReturn = new Set(
    (context.offer?.facts ?? [])
      .filter(({ kind }) => kind === "in_return")
      .flatMap(({ text }) => priceFiguresOf(text)),
  );
  if (context.offer?.pricingPublished !== true && namesOtherPrice(answer.body, inReturn))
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

function formFailures(answer: DraftAnswer, context: DraftingContext): CheckFailure[] {
  const { rules, voice } = context;
  const failures: CheckFailure[] = voice.bannedPhrases
    .filter((phrase) => saysPhrase(answer.body, phrase))
    .map((phrase) => ({ check: "banned_phrase", detail: phrase }));
  const words = wordCount(answer.body);
  if (words > rules.maxWords)
    failures.push({
      check: "too_long",
      detail: `${String(words)} of ${String(rules.maxWords)} words`,
    });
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
  return failures;
}

/** Every check the answer fails against its context; empty when it passes. */
export function checkDraft(answer: DraftAnswer, context: DraftingContext): CheckFailure[] {
  return [
    ...claimFailures(answer, context),
    ...textFailures(answer, context),
    ...commitmentFailures(answer.body, context.account, context.attributes),
    ...formFailures(answer, context),
  ];
}

/**
 * The checks of a reply given as text alone (by a person's agent): figures,
 * prices, links, earlier commitments, length and signature. It lists no
 * claims, so none is checked.
 */
export function writtenTextFailures(body: string, context: DraftingContext): CheckFailure[] {
  return checkDraft({ body, claims: [] }, context);
}

/** The distinct checks that failed, in the catalog's order. */
export function failedChecks(failures: readonly CheckFailure[]): DraftCheck[] {
  return inCheckOrder(failures.map((failure) => failure.check));
}
