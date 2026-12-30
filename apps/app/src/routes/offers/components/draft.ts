/**
 * An offer being edited: its fields as the form holds them, the checks the
 * API makes before saving (said here first, in words), and the body the API
 * takes. Empty value props and proof points are left out when saving.
 */
import { OFFER_LIST_ITEMS_MAX } from "@ce/core/constants";
import type { OfferGoal } from "@ce/core/kinds";
import type { OffersWord } from "./messages.ts";
import type { OfferInput } from "../queries.ts";

export interface OfferDraft {
  readonly name: string;
  readonly oneLiner: string;
  readonly productUrl: string;
  readonly valueProps: readonly string[];
  readonly proofPoints: readonly string[];
  readonly pricingText: string;
  readonly pricingPublished: boolean;
  readonly goal: OfferGoal;
  readonly ask: string;
  readonly inReturn: readonly string[];
  readonly notOffered: readonly string[];
}

export type ListKey = "valueProps" | "proofPoints" | "inReturn" | "notOffered";

/** What an offer is for until someone picks: a sale. */
export const FIRST_GOAL: OfferGoal = "sell";

export const EMPTY_DRAFT: OfferDraft = {
  name: "",
  oneLiner: "",
  productUrl: "",
  valueProps: [""],
  proofPoints: [""],
  pricingText: "",
  pricingPublished: false,
  goal: FIRST_GOAL,
  ask: "",
  inReturn: [""],
  notOffered: [""],
};

/** The form's fields for saved (or drafted) content; a list shows one empty line at least. */
export function draftOf(content: OfferInput): OfferDraft {
  const lines = (values: readonly string[]) => (values.length === 0 ? [""] : [...values]);
  return {
    name: content.name,
    oneLiner: content.oneLiner,
    productUrl: content.productUrl ?? "",
    valueProps: lines(content.valueProps),
    proofPoints: lines(content.proofPoints),
    pricingText: content.pricing.text ?? "",
    pricingPublished: content.pricing.published,
    goal: content.goal ?? FIRST_GOAL,
    ask: content.ask ?? "",
    inReturn: lines(content.inReturn ?? []),
    notOffered: lines(content.notOffered ?? []),
  };
}

/** The body the API takes. */
export function bodyOf(draft: OfferDraft): OfferInput {
  const kept = (values: readonly string[]) =>
    values.map((value) => value.trim()).filter((value) => value !== "");
  const url = draft.productUrl.trim();
  const pricing = draft.pricingText.trim();
  const ask = draft.ask.trim();
  return {
    name: draft.name.trim(),
    oneLiner: draft.oneLiner.trim(),
    productUrl: url === "" ? null : url,
    valueProps: kept(draft.valueProps),
    proofPoints: kept(draft.proofPoints),
    pricing: {
      text: pricing === "" ? null : pricing,
      published: pricing !== "" && draft.pricingPublished,
    },
    goal: draft.goal,
    ask: ask === "" ? null : ask,
    inReturn: kept(draft.inReturn),
    notOffered: kept(draft.notOffered),
  };
}

/** Whether `text` is an address the agent and the API take: https, with a domain name. */
export function isProductAddress(text: string): boolean {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/** What stops the draft being saved, by field, or an empty object. */
export function problemsOf(draft: OfferDraft): Record<string, OffersWord> {
  const problems: Record<string, OffersWord> = {};
  if (draft.name.trim() === "") problems["name"] = "offers.check.name";
  if (draft.oneLiner.trim() === "") problems["oneLiner"] = "offers.check.oneLiner";
  if (draft.productUrl.trim() !== "" && !isProductAddress(draft.productUrl))
    problems["productUrl"] = "offers.check.address";
  if (draft.pricingPublished && draft.pricingText.trim() === "")
    problems["pricingText"] = "offers.check.pricing";
  return problems;
}

export function canAddLine(values: readonly string[]): boolean {
  return values.length < OFFER_LIST_ITEMS_MAX;
}

/** Whether the form asks what they do and get: for any goal but a sale, or once either is filled in. */
export function asksForMore({ goal, ask, inReturn }: OfferDraft): boolean {
  return goal !== FIRST_GOAL || ask !== "" || inReturn.some((line) => line !== "");
}
