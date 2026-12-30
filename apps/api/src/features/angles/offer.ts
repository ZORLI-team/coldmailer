/**
 * The offer an angle sells (AC-F040-1): the persona version's offer at its
 * current version, as the facts a first email may claim (its one-liner,
 * value props and proof points, labelled `F1`, `F2`...). Prices and
 * approved answers are left out: a first email names no price and answers
 * no question. What we do not offer is no fact to state either: it comes
 * with the aim (CR-254), as something never to promise. Ids are the offer's own (`<offer>/v<version>/<kind>/<n>`).
 */
import type { ScopedRepository } from "@ce/db";
import { offerAim, offerFacts } from "../offers/index.ts";
import { findOffer, versionOf } from "../offers/store.ts";
import { labelled, type AngleContext } from "./context.ts";

export interface OfferForAngle {
  readonly offerId: string;
  readonly version: number;
  readonly context: NonNullable<AngleContext["offer"]>;
}

export async function offerContext(
  workspace: ScopedRepository,
  offerId: string | null,
): Promise<OfferForAngle | null> {
  if (offerId === null) return null;
  const offer = await findOffer(workspace, offerId);
  const content = offer === null ? null : await versionOf(workspace, offer.id, offer.version);
  if (offer === null || content === null) return null;
  const facts = offerFacts(content, []).filter(
    (fact) => fact.kind !== "pricing" && fact.kind !== "answer" && fact.kind !== "not_offered",
  );
  return {
    offerId: offer.id,
    version: offer.version,
    context: {
      name: content.name,
      aim: await offerAim(workspace, content),
      facts: labelled(
        "F",
        facts.map((fact) => ({ id: fact.id, text: fact.text })),
      ),
    },
  };
}
