/**
 * The drafting context of one draft-checker evaluation case (CR-054): the
 * base context of the drafting fixtures with the case's changes, layer by
 * layer.
 */
import type { DraftingContext } from "../context/layers.ts";
import type { EvalCase } from "../eval.ts";
import { contextFixture } from "./context.ts";

export function draftingContextOf(item: EvalCase): DraftingContext {
  const base = contextFixture();
  const changes = item.context;
  if (changes === undefined) return base;
  const offer = base.offer;
  const extra = changes.offer?.extraFacts ?? [];
  return {
    ...base,
    rules: { ...base.rules, ...changes.rules },
    triage:
      changes.triage === undefined
        ? base.triage
        : {
            ...changes.triage,
            questions: changes.triage.questions.map((text, at) => ({
              label: `Q${String(at + 1)}`,
              text,
            })),
          },
    offer:
      offer === null
        ? null
        : {
            ...offer,
            pricingPublished: changes.offer?.pricingPublished ?? offer.pricingPublished,
            facts: [
              ...offer.facts,
              ...extra.map((fact, at) => ({
                ...fact,
                label: `F${String(offer.facts.length + at + 1)}`,
                id: `extra-${String(at)}`,
              })),
            ],
          },
    company:
      base.company === null || changes.company === undefined
        ? base.company
        : {
            ...base.company,
            evidence: base.company.evidence.slice(0, changes.company.evidenceKept),
          },
  };
}
